import { AiError, type LlmProvider } from "./types";
import { AnthropicProvider } from "./providers/anthropic";
import { FoundryProvider } from "./providers/foundry";
import { AzureOpenAiProvider } from "./providers/azureOpenai";
import { MockProvider } from "./providers/mock";

export * from "./types";
export * from "./json";
export { BaseProvider, modelsFromEnv } from "./base";
export { MockProvider, demoReply } from "./providers/mock";
export * from "./prompts";

export const AI_PROVIDERS = ["azure-foundry", "azure-openai", "anthropic", "mock", "none"] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

/** Nom du fournisseur configuré (brief §6.1 : AI_PROVIDER, azure-foundry par défaut en prod). */
export function providerName(env: NodeJS.ProcessEnv = process.env): AiProviderName {
  const v = (env.AI_PROVIDER ?? "").trim() || (env.NODE_ENV === "production" ? "azure-foundry" : "none");
  if (!(AI_PROVIDERS as readonly string[]).includes(v)) throw new AiError(`AI_PROVIDER=${v} inconnu (valeurs : ${AI_PROVIDERS.join(", ")}).`, "config");
  return v as AiProviderName;
}

/** Fabrique le fournisseur d'après l'environnement, sans changer de code. `none` → null (IA désactivée). */
export function createProvider(env: NodeJS.ProcessEnv = process.env): LlmProvider | null {
  switch (providerName(env)) {
    case "azure-foundry": return new FoundryProvider(env);
    case "azure-openai": return new AzureOpenAiProvider(env);
    case "anthropic": return new AnthropicProvider(env);
    case "mock": return new MockProvider(true);
    case "none": return null;
  }
}

/** Description de la configuration IA (sans secrets), pour l'écran Admin. */
export function describeAiConfig(env: NodeJS.ProcessEnv = process.env): { provider: string; endpoint: string; models: Record<string, string>; auth: string; error?: string } {
  let provider = "?"; let error: string | undefined;
  try { provider = providerName(env); } catch (e) { error = (e as Error).message; }
  const models = { fast: env.AI_MODEL_FAST ?? "", default: env.AI_MODEL_DEFAULT ?? "", smart: env.AI_MODEL_SMART ?? "" };
  const endpoint = provider === "azure-foundry" ? env.AZURE_FOUNDRY_ENDPOINT ?? "" : provider === "azure-openai" ? env.AZURE_OPENAI_ENDPOINT ?? "" : provider === "anthropic" ? "api.anthropic.com" : "";
  const auth = provider === "anthropic" ? (env.ANTHROPIC_API_KEY ? "clé API" : "clé manquante") : provider === "azure-foundry" ? (env.AZURE_FOUNDRY_API_KEY ? "clé API" : "identité managée / Entra ID") : provider === "azure-openai" ? (env.AZURE_OPENAI_API_KEY ? "clé API" : "identité managée / Entra ID") : "—";
  return { provider, endpoint, models, auth, error };
}
