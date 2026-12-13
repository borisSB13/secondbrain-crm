import type { ZodType } from "zod";
import { BaseProvider, type RawAttempt } from "../base";
import { AiError, type GenerateJsonRequest } from "../types";
import { parseAndValidate } from "../json";

export type MockReply = unknown | string | ((req: GenerateJsonRequest<unknown>, prompt: string) => unknown | string);
export interface MockCall { feature: string; tier: string; system: string; prompt: string }

/**
 * Fournisseur simulé : pour les tests (réponses programmées, appels enregistrés) et pour le mode démo
 * local (AI_PROVIDER=mock) où il renvoie une réponse plausible par usage.
 */
export class MockProvider extends BaseProvider {
  readonly name = "mock";
  readonly calls: MockCall[] = [];
  private queue: MockReply[] = [];
  constructor(private readonly demo = false) { super(); }

  /** Programme la ou les prochaines réponses (objet, texte brut à parser, ou fonction). */
  reply(...replies: MockReply[]): this { this.queue.push(...replies); return this; }
  reset(): void { this.queue = []; this.calls.length = 0; }

  protected async attempt<T>(req: GenerateJsonRequest<T>, prompt: string): Promise<RawAttempt<T>> {
    this.calls.push({ feature: req.feature, tier: req.tier, system: req.system, prompt });
    let r: MockReply;
    if (this.queue.length) r = this.queue.shift();
    else if (this.demo) r = demoReply(req.feature);
    else throw new AiError("MockProvider : aucune réponse programmée pour « " + req.feature + " ».", "provider");
    if (typeof r === "function") r = (r as (req: GenerateJsonRequest<unknown>, prompt: string) => unknown)(req as GenerateJsonRequest<unknown>, prompt);
    if (r instanceof Error) throw r;
    const data = typeof r === "string" ? parseAndValidate(req.schema, r) : validateOrThrow(req.schema, r);
    const words = (s: string) => Math.ceil(s.length / 4);
    return { data, model: "mock", inputTokens: words(req.system) + words(prompt), outputTokens: words(JSON.stringify(data)) };
  }
}

function validateOrThrow<T>(schema: ZodType<T>, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) throw new AiError("La réponse du modèle ne respecte pas le format attendu : " + r.error.issues[0]?.message, "invalid_json");
  return r.data;
}

/** Réponses de démonstration (marquées « démo ») pour tester l'interface sans fournisseur IA. */
export function demoReply(feature: string): unknown {
  const tag = " (réponse de démonstration, sans IA)";
  switch (feature) {
    case "call_note_polish":
      return { note: "Note mise au propre" + tag };
    case "contact_summary":
      return { sections: [
        { title: "Rôle & périmètre", bullets: ["Interlocuteur commercial du compte, périmètre à préciser dans le CRM" + tag] },
        { title: "Dernier échange", bullets: ["Voir l'historique ci-dessous : la synthèse réelle sera rédigée par le modèle configuré"] },
      ] };
    case "account_summary":
      return { sections: [
        { title: "Organisation commerciale", bullets: ["Force de vente et outils à confirmer dans les champs du compte" + tag] },
        { title: "Sujets en cours", bullets: ["Les interactions récentes du compte sont reprises dans la synthèse réelle"] },
      ] };
    case "event_brief":
      return { sections: [
        { title: "Solution CRM", bullets: ["CRM en place : voir la fiche compte" + tag] },
        { title: "Avec nous", bullets: ["Relation à reprendre d'après les dernières interactions"] },
      ] };
    case "note_context":
      return { conversations: ["Dernier échange : voir les interactions du compte" + tag], crm: "", reps: "", ta: [], org: [] };
    case "account_suggestions":
      return { suggestions: [] };
    case "import_categories":
    case "import_regions":
      return { items: [] };
    default:
      return {};
  }
}
