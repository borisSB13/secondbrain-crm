import { AzureOpenAI } from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { DefaultAzureCredential, getBearerTokenProvider } from "@azure/identity";
import { BaseProvider, modelsFromEnv, schemaName, type ModelMap, type RawAttempt } from "../base";
import { AiError, type GenerateJsonRequest } from "../types";
import { parseAndValidate } from "../json";

/** Azure OpenAI (identité managée), sortie JSON structurée via response_format. */
export class AzureOpenAiProvider extends BaseProvider {
  readonly name = "azure-openai";
  private readonly client: AzureOpenAI;
  private readonly models: ModelMap;
  constructor(env: NodeJS.ProcessEnv = process.env) {
    super();
    const endpoint = (env.AZURE_OPENAI_ENDPOINT ?? "").trim();
    if (!endpoint) throw new AiError("AZURE_OPENAI_ENDPOINT est vide alors que AI_PROVIDER=azure-openai.", "config");
    const apiKey = (env.AZURE_OPENAI_API_KEY ?? "").trim();
    const auth = apiKey ? { apiKey } : { azureADTokenProvider: getBearerTokenProvider(new DefaultAzureCredential(), "https://cognitiveservices.azure.com/.default") };
    this.client = new AzureOpenAI({ endpoint, apiVersion: (env.AZURE_OPENAI_API_VERSION ?? "").trim() || "2024-10-21", ...auth, maxRetries: 2 });
    this.models = modelsFromEnv(env, {}, "Azure OpenAI");
  }

  protected async attempt<T>(req: GenerateJsonRequest<T>, prompt: string): Promise<RawAttempt<T>> {
    const model = this.models[req.tier];
    let res;
    try {
      res = await this.client.chat.completions.create({
        model,
        max_completion_tokens: req.maxTokens ?? 8000,
        messages: [{ role: "system", content: req.system }, { role: "user", content: prompt }],
        response_format: zodResponseFormat(req.schema, schemaName(req.schema)),
      });
    } catch (e) {
      const err = e as { status?: number; message?: string };
      if (err?.status === 429) throw new AiError("Trop de demandes : réessaie dans quelques minutes.", "rate_limited");
      if (err?.status === 401 || err?.status === 403) throw new AiError("Accès au modèle refusé : vérifiez l'identité managée (" + (err.message ?? "") + ").", "config");
      throw new AiError("Erreur du fournisseur IA : " + (err?.message ?? "erreur inconnue"), "provider");
    }
    const choice = res.choices[0];
    if (choice?.message?.refusal) throw new AiError("Le modèle a refusé de répondre à cette demande.", "refusal");
    if (choice?.finish_reason === "length") throw new AiError("Réponse tronquée : augmentez maxTokens.", "provider");
    return { data: parseAndValidate(req.schema, choice?.message?.content ?? ""), model: res.model ?? model, inputTokens: res.usage?.prompt_tokens ?? null, outputTokens: res.usage?.completion_tokens ?? null };
  }
}
