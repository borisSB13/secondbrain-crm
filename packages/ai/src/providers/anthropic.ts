import Anthropic from "@anthropic-ai/sdk";
import { AnthropicLikeProvider } from "./anthropicLike";
import { modelsFromEnv } from "../base";
import { AiError } from "../types";

/** API Anthropic directe (ANTHROPIC_API_KEY, référence Key Vault en prod). */
export class AnthropicProvider extends AnthropicLikeProvider {
  readonly name = "anthropic";
  constructor(env: NodeJS.ProcessEnv = process.env) {
    const apiKey = (env.ANTHROPIC_API_KEY ?? "").trim();
    if (!apiKey) throw new AiError("ANTHROPIC_API_KEY est vide alors que AI_PROVIDER=anthropic.", "config");
    super(new Anthropic({ apiKey, maxRetries: 2 }), modelsFromEnv(env, { fast: "claude-haiku-5-5", default: "claude-haiku-5-5", smart: "claude-haiku-5-5" }, "Anthropic"));
  }
}
