import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { BaseProvider, type ModelMap, type RawAttempt } from "../base";
import { AiError, type GenerateJsonRequest } from "../types";
import { parseAndValidate } from "../json";

/** Client Anthropic « direct » ou Foundry : même SDK, même surface `messages.parse`. */
type MessagesClient = { messages: Pick<Anthropic["messages"], "parse"> };

export abstract class AnthropicLikeProvider extends BaseProvider {
  constructor(protected readonly client: MessagesClient, protected readonly models: ModelMap) { super(); }

  protected async attempt<T>(req: GenerateJsonRequest<T>, prompt: string): Promise<RawAttempt<T>> {
    const model = this.models[req.tier];
    let res: Awaited<ReturnType<MessagesClient["messages"]["parse"]>>;
    try {
      res = await this.client.messages.parse({
        model,
        max_tokens: req.maxTokens ?? 8000,
        system: req.system,
        messages: [{ role: "user", content: prompt }],
        output_config: { format: zodOutputFormat(req.schema) },
      });
    } catch (e) {
      throw mapError(e);
    }
    if (res.stop_reason === "refusal") throw new AiError("Le modèle a refusé de répondre à cette demande.", "refusal");
    if (res.stop_reason === "max_tokens") throw new AiError("Réponse tronquée : augmentez maxTokens.", "provider");
    const usage = { inputTokens: res.usage?.input_tokens ?? null, outputTokens: res.usage?.output_tokens ?? null };
    // parsed_output est déjà validé par le SDK ; sinon on retombe sur le texte (relance si invalide).
    const parsed = (res as { parsed_output?: T | null }).parsed_output;
    if (parsed) return { data: parsed, model: res.model ?? model, ...usage };
    const text = res.content.map((b: { type: string; text?: string }) => (b.type === "text" ? b.text ?? "" : "")).join("");
    return { data: parseAndValidate(req.schema, text), model: res.model ?? model, ...usage };
  }
}

function mapError(e: unknown): Error {
  const err = e as { status?: number; message?: string; name?: string; error?: { error?: { message?: string } } };
  const msg = err?.error?.error?.message ?? err?.message ?? "erreur inconnue";
  if (err?.status === 429) return new AiError("Trop de demandes : réessaie dans quelques minutes.", "rate_limited");
  if (err?.status === 401 || err?.status === 403) return new AiError("Accès au modèle refusé : vérifiez la clé ou l'identité managée (" + msg + ").", "config");
  if (err?.status === 404) return new AiError("Modèle ou déploiement introuvable : vérifiez AI_MODEL_* (" + msg + ").", "config");
  if (e instanceof AiError) return e;
  return new AiError("Erreur du fournisseur IA : " + msg, "provider");
}
