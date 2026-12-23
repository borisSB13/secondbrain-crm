"use server";
import { revalidatePath } from "next/cache";
import {
  contactSummaryPrompt, contactSummarySchema, contactSummaryClean,
  accountSummaryPrompt, accountSummarySchema, accountSummaryClean,
  eventBriefPrompt, eventBriefSchema, eventBriefClean,
  suggestionsPrompt, suggestionsSchema, suggestionsClean, pendingSuggestions,
  AiError, type Section, type SuggestionItem,
} from "@sbcrm/ai";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { runAi, aiErrorMessage } from "@/lib/ai";
import { contactSummaryInput, accountSummaryInput, eventBriefInput, suggestionsInput, currentSugValues } from "@/lib/ai/gather";

export type SummaryKind = "contact_summary" | "account_summary" | "event_brief";
/** Contenu stocké dans `ai_summaries.content`. */
export type SummaryContent = { sections: Section[]; meta: { n: number; nn: number } };
export type SummaryRecord = { content: SummaryContent; generatedAt: string; generatedBy: string };
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const KINDS: Record<SummaryKind, { entity: "contact" | "account"; kind: "summary" | "event_brief"; path: (id: string) => string }> = {
  contact_summary: { entity: "contact", kind: "summary", path: (id) => `/contacts/${id}` },
  account_summary: { entity: "account", kind: "summary", path: (id) => `/comptes/${id}` },
  event_brief: { entity: "account", kind: "event_brief", path: (id) => `/comptes/${id}` },
};

/** Usages n° 1, 2 et 3 : génère (ou régénère) une synthèse et la stocke dans `ai_summaries`. */
export async function generateSummary(kind: SummaryKind, id: string): Promise<Result<SummaryRecord>> {
  const me = await getMe();
  try {
    let sections: Section[]; let meta: { n: number; nn: number };
    if (kind === "contact_summary") {
      const g = await contactSummaryInput(id); if (!g) return { ok: false, error: "Contact introuvable" };
      const { system, prompt } = contactSummaryPrompt(g.input);
      const r = await runAi({ feature: kind, system, prompt, schema: contactSummarySchema, tier: "default" });
      sections = contactSummaryClean(r.data); meta = { n: g.n, nn: g.nn };
    } else if (kind === "account_summary") {
      const g = await accountSummaryInput(id); if (!g) return { ok: false, error: "Compte introuvable" };
      const { system, prompt } = accountSummaryPrompt(g.input);
      const r = await runAi({ feature: kind, system, prompt, schema: accountSummarySchema, tier: "default" });
      sections = accountSummaryClean(r.data); meta = { n: g.n, nn: g.nn };
    } else {
      const g = await eventBriefInput(id); if (!g) return { ok: false, error: "Compte introuvable" };
      const { system, prompt } = eventBriefPrompt(g.input);
      const r = await runAi({ feature: kind, system, prompt, schema: eventBriefSchema, tier: "default" });
      sections = eventBriefClean(r.data); meta = { n: g.n, nn: g.nn };
    }
    if (!sections.length) throw new AiError("Réponse vide", "empty");
    const k = KINDS[kind];
    const content: SummaryContent = { sections, meta };
    const row = await getDb().aiSummary.upsert({
      where: { entity_entityId_kind: { entity: k.entity, entityId: id, kind: k.kind } },
      create: { entity: k.entity, entityId: id, kind: k.kind, content, generatedBy: me },
      update: { content, generatedBy: me, generatedAt: new Date() },
    });
    revalidatePath(k.path(id)); if (kind === "event_brief") revalidatePath("/events");
    return { ok: true, data: { content, generatedAt: row.generatedAt.toISOString(), generatedBy: row.generatedBy } };
  } catch (e) {
    return { ok: false, error: aiErrorMessage(e) };
  }
}

/** Brief salon d'un compte : lecture (sans génération) pour la fenêtre Events. */
export async function loadEventBrief(accountId: string): Promise<SummaryRecord | null> {
  await getMe();
  const row = await getDb().aiSummary.findUnique({ where: { entity_entityId_kind: { entity: "account", entityId: accountId, kind: "event_brief" } } });
  return row ? { content: row.content as SummaryContent, generatedAt: row.generatedAt.toISOString(), generatedBy: row.generatedBy } : null;
}

/** Usage n° 5 : analyse les notes du compte et stocke les suggestions à valider dans `accounts.suggestions`. */
export async function generateSuggestions(accountId: string): Promise<Result<{ pending: number }>> {
  const me = await getMe();
  try {
    const g = await suggestionsInput(accountId); if (!g) return { ok: false, error: "Compte introuvable" };
    const { system, prompt } = suggestionsPrompt(g.input);
    const r = await runAi({ feature: "account_suggestions", system, prompt, schema: suggestionsSchema, tier: "default" });
    const items: SuggestionItem[] = suggestionsClean(r.data);
    const db = getDb();
    const a = await db.account.update({ where: { id: accountId }, data: { suggestions: { t: Date.now(), by: me, items } } });
    revalidatePath(`/comptes/${accountId}`);
    return { ok: true, data: { pending: pendingSuggestions(items, currentSugValues(a), a.suggestionsDismissed).length } };
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? "Analyse impossible : " + e.message : "Analyse impossible : " + ((e as Error)?.message ?? "erreur") };
  }
}

/** Note d'appel dictée à la voix : mise au propre (ponctuation, fautes, noms) sans rien inventer. */
export async function polishCallNote(text: string, context: { contact: string; account: string }): Promise<Result<string>> {
  await getMe();
  const raw = String(text ?? "").trim().slice(0, 4000);
  if (!raw) return { ok: false, error: "Rien à mettre au propre" };
  try {
    const r = await runAi({
      feature: "call_note_polish", tier: "fast", maxTokens: 600,
      system: "Tu es l'assistant d'un commercial qui vient de passer un appel de prospection. On te donne une note dictée à la voix (transcription brute, en français). Réécris-la proprement : ponctuation, orthographe, phrases courtes, à la première personne, en gardant TOUT le contenu et sans rien ajouter ni interpréter. Les noms propres du contexte doivent être orthographiés correctement. Réponds en JSON {\"note\": \"...\"}.",
      prompt: `Contexte : contact ${context.contact.slice(0, 200)} chez ${context.account.slice(0, 200)}.\nNote dictée :\n${raw}`,
      schema: z.object({ note: z.string().min(1).max(4000) }),
    });
    return { ok: true, data: r.data.note.trim() };
  } catch (e) { return { ok: false, error: aiErrorMessage(e) }; }
}
