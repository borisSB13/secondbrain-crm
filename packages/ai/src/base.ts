import type { ZodType } from "zod";
import { AiError, type AiTier, type GenerateJsonRequest, type GenerateJsonResult, type LlmProvider } from "./types";
import { RETRY_SUFFIX } from "./json";

export interface RawAttempt<T> { data: T; model: string; inputTokens: number | null; outputTokens: number | null }

/** Un fournisseur n'implémente qu'une tentative ; la relance sur JSON invalide est commune (brief §6.1 : « réessayer une fois »). */
export abstract class BaseProvider implements LlmProvider {
  abstract readonly name: string;
  protected abstract attempt<T>(req: GenerateJsonRequest<T>, prompt: string): Promise<RawAttempt<T>>;

  async generateJson<T>(req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>> {
    try {
      const r = await this.attempt(req, req.prompt);
      return { ...r, attempts: 1 };
    } catch (e) {
      if (!(e instanceof AiError) || e.code !== "invalid_json") throw e;
      const r = await this.attempt(req, req.prompt + RETRY_SUFFIX);
      return { ...r, attempts: 2 };
    }
  }
}

export type ModelMap = Record<AiTier, string>;

/** Modèles par niveau depuis AI_MODEL_FAST / DEFAULT / SMART, avec repli sur des valeurs par défaut. */
export function modelsFromEnv(env: NodeJS.ProcessEnv, defaults: Partial<ModelMap>, providerLabel: string): ModelMap {
  const pick = (tier: AiTier, key: string): string => {
    const v = (env[key] ?? "").trim() || defaults[tier] || (tier !== "default" ? (env.AI_MODEL_DEFAULT ?? "").trim() || defaults.default : "") || "";
    if (!v) throw new AiError(`${key} n'est pas défini : indiquez le nom du déploiement ${providerLabel} pour le niveau « ${tier} ».`, "config");
    return v;
  };
  return { fast: pick("fast", "AI_MODEL_FAST"), default: pick("default", "AI_MODEL_DEFAULT"), smart: pick("smart", "AI_MODEL_SMART") };
}

export function schemaName(schema: ZodType<unknown>): string {
  return (schema as { description?: string }).description?.replace(/[^a-z0-9_]/gi, "_") || "output";
}
