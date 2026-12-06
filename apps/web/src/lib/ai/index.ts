import "server-only";
import { createProvider, providerName, AiError, type GenerateJsonRequest, type GenerateJsonResult, type LlmProvider } from "@sbcrm/ai";
import { getDb } from "../db";

/**
 * Point d'entrée unique des appels IA côté app (brief §6.1) : fournisseur choisi par AI_PROVIDER,
 * journal `ai_runs` (feature, modèle, tokens, durée, statut ; jamais le contenu des prompts).
 */
let provider: LlmProvider | null | undefined;
let providerError: string | null = null;

export function getAiProvider(): LlmProvider | null {
  if (provider === undefined) {
    try { provider = createProvider(process.env); providerError = null; }
    catch (e) { provider = null; providerError = (e as Error).message; }
  }
  return provider;
}

/** L'IA est-elle utilisable ? (fournisseur configuré, `none` = désactivée) */
export function aiEnabled(): boolean { return getAiProvider() !== null; }
export function aiStatus(): { enabled: boolean; provider: string; error: string | null } {
  const p = getAiProvider();
  let name = "none"; try { name = providerName(process.env); } catch { /* erreur déjà dans providerError */ }
  return { enabled: p !== null, provider: p?.name ?? name, error: providerError };
}

/** Exécute une génération JSON et la journalise dans `ai_runs`. Relance (JSON invalide) gérée par le fournisseur. */
export async function runAi<T>(req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>> {
  const p = getAiProvider();
  if (!p) throw new AiError(providerError ?? "IA désactivée : définissez AI_PROVIDER (azure-foundry, azure-openai, anthropic ou mock).", "config");
  const db = getDb(); const t0 = Date.now();
  try {
    const r = await p.generateJson(req);
    await db.aiRun.create({ data: { feature: req.feature, provider: p.name, model: r.model, tier: req.tier, inputTokens: r.inputTokens, outputTokens: r.outputTokens, durationMs: Date.now() - t0, status: r.attempts > 1 ? "ok_retry" : "ok" } }).catch(() => undefined);
    return r;
  } catch (e) {
    const err = e as Error & { code?: string };
    await db.aiRun.create({ data: { feature: req.feature, provider: p.name, model: "", tier: req.tier, durationMs: Date.now() - t0, status: "error", error: `${err.code ?? "error"}: ${String(err.message ?? err).slice(0, 500)}` } }).catch(() => undefined);
    throw e;
  }
}

/** Message d'erreur affichable (sans détail technique inutile). */
export function aiErrorMessage(e: unknown): string {
  if (e instanceof AiError) {
    if (e.code === "rate_limited") return "Trop de demandes : réessaie dans quelques minutes.";
    if (e.code === "empty") return "Réponse vide du modèle.";
    return e.message;
  }
  return "Résumé impossible : " + ((e as Error)?.message ?? "erreur inconnue");
}
