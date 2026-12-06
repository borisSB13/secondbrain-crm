import type { ZodType } from "zod";

export type AiTier = "fast" | "default" | "smart";

/** Requête de génération JSON : un seul point d'entrée pour tous les usages IA (brief §6.1). */
export interface GenerateJsonRequest<T> {
  /** Nom de l'usage, pour le journal `ai_runs` (contact_summary, account_summary, …). */
  feature: string;
  system: string;
  prompt: string;
  schema: ZodType<T>;
  tier: AiTier;
  maxTokens?: number;
}

export interface GenerateJsonResult<T> {
  data: T;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Nombre d'appels au fournisseur (2 si la première réponse n'était pas un JSON valide). */
  attempts: number;
}

export interface LlmProvider {
  readonly name: string;
  generateJson<T>(req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>>;
}

/** Erreur IA avec un message affichable en français. */
export class AiError extends Error {
  constructor(message: string, public readonly code: "config" | "invalid_json" | "refusal" | "rate_limited" | "provider" | "empty" = "provider") {
    super(message);
    this.name = "AiError";
  }
}
