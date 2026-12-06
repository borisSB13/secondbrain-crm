import { AnthropicFoundry } from "@anthropic-ai/foundry-sdk";
import { DefaultAzureCredential, getBearerTokenProvider } from "@azure/identity";
import { AnthropicLikeProvider } from "./anthropicLike";
import { modelsFromEnv } from "../base";
import { AiError } from "../types";

/**
 * Claude déployé dans Microsoft Foundry (fournisseur par défaut en prod).
 * Auth : identité managée / Entra ID via DefaultAzureCredential ; AZURE_FOUNDRY_API_KEY possible en dev.
 * Les modèles sont des noms de déploiement (AI_MODEL_*), sans valeur par défaut.
 */
export class FoundryProvider extends AnthropicLikeProvider {
  readonly name = "azure-foundry";
  constructor(env: NodeJS.ProcessEnv = process.env) {
    const endpoint = (env.AZURE_FOUNDRY_ENDPOINT ?? "").trim();
    if (!endpoint) throw new AiError("AZURE_FOUNDRY_ENDPOINT est vide alors que AI_PROVIDER=azure-foundry.", "config");
    const apiKey = (env.AZURE_FOUNDRY_API_KEY ?? "").trim();
    const auth = apiKey
      ? { apiKey }
      : { azureADTokenProvider: getBearerTokenProvider(new DefaultAzureCredential(), (env.AZURE_FOUNDRY_SCOPE ?? "").trim() || "https://ai.azure.com/.default") };
    super(new AnthropicFoundry({ baseURL: endpoint.replace(/\/+$/, "") + "/", ...auth, maxRetries: 2 }), modelsFromEnv(env, {}, "Foundry"));
  }
}
