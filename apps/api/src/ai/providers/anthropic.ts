import { z } from "zod";

import type { AiTuning, AnthropicConfig } from "../config";
import type { InsightsProvider, StructuredProvider, StructuredRequest, TranslationProvider } from "../types";
import { DEFAULT_AI_TUNING } from "../config";
import {
  INSIGHTS_JSON_SCHEMA,
  INSIGHTS_SYSTEM_PROMPT,
  InsightsFormatError,
  insightsUserPrompt,
  parseInsights,
  withOrganizationInstructions,
} from "../insights";
import { TRANSLATION_JSON_SCHEMA, TRANSLATION_SYSTEM_PROMPT, translationUserPrompt } from "../translation";
import { AiProviderError, AiRefusedError, providerErrorFrom } from "./errors";

const PROVIDER = "anthropic";
const API_VERSION = "2026-10-21";

type ChatTuning = Pick<AiTuning, "llmTimeoutMs" | "llmMaxTokens">;

/**
 * Models that accept server-side refusal fallbacks: on a policy decline the
 * API re-runs the request on a fallback model inside the same call.
 */
const FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Claude declined to answer (`stop_reason: "refusal"`), fallbacks included. */
export class InsightsRefusedError extends AiRefusedError {
  readonly category: string | null;

  constructor(category: string | null) {
    super(`Claude declined to generate insights${category ? ` (${category})` : ""}`);
    this.name = "InsightsRefusedError";
    this.category = category;
  }
}

const MessageResponse = z.object({
  content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })),
  stop_reason: z.string().nullable(),
  stop_details: z.looseObject({ category: z.string().nullable().optional() }).nullable().optional(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

type ClaudeMessage = z.infer<typeof MessageResponse>;

/** One Messages API call with structured JSON output (and refusal fallbacks where the model has them). */
async function sendStructured(
  config: AnthropicConfig,
  tuning: ChatTuning,
  request: StructuredRequest,
): Promise<ClaudeMessage> {
  const fallbacks = FALLBACK_MODELS.has(config.model);
  const response = await fetch(`${config.baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": API_VERSION,
      "content-type": "application/json",
      ...(fallbacks ? { "anthropic-beta": FALLBACK_BETA } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: tuning.llmMaxTokens,
      system: request.system,
      messages: [{ role: "user", content: request.user }],
      output_config: { format: { type: "json_schema", schema: request.schema } },
      ...(fallbacks ? { fallbacks: "default" } : {}),
    }),
    signal: AbortSignal.timeout(tuning.llmTimeoutMs),
  });
  if (!response.ok) throw await providerErrorFrom(PROVIDER, response);

  const parsed = MessageResponse.safeParse(await response.json());
  if (!parsed.success) {
    throw new AiProviderError(PROVIDER, response.status, `Unexpected response: ${parsed.error.message}`);
  }
  return parsed.data;
}

function replyText(message: ClaudeMessage): string {
  return message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

function tokensOf(message: ClaudeMessage): number {
  return message.usage.input_tokens + message.usage.output_tokens;
}

/** Chapters and summary in one Claude call with structured JSON output. */
export function createClaudeInsights(
  config: AnthropicConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): InsightsProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async generate(input) {
      const message = await sendStructured(config, tuning, {
        system: withOrganizationInstructions(INSIGHTS_SYSTEM_PROMPT, input.instructions),
        user: insightsUserPrompt(input),
        schema: INSIGHTS_JSON_SCHEMA,
      });
      if (message.stop_reason === "refusal") {
        throw new InsightsRefusedError(message.stop_details?.category ?? null);
      }
      if (message.stop_reason === "max_tokens") throw new InsightsFormatError("Insights reply was cut off");
      return {
        insights: parseInsights(replyText(message), input.durationSeconds),
        tokensUsed: tokensOf(message),
        outputTokens: message.usage.output_tokens,
      };
    },
  };
}

/**
 * Caption translation, one Claude call per batch with structured JSON
 * output. A reply cut off at the token limit is returned as it is: it is
 * incomplete JSON, so the batch is retried.
 */
export function createClaudeTranslation(
  config: AnthropicConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): TranslationProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async translate(batch) {
      const message = await sendStructured(config, tuning, {
        system: TRANSLATION_SYSTEM_PROMPT,
        user: translationUserPrompt(batch),
        schema: TRANSLATION_JSON_SCHEMA,
      });
      if (message.stop_reason === "refusal") {
        const category = message.stop_details?.category;
        throw new AiRefusedError(`Claude declined to translate the captions${category ? ` (${category})` : ""}`);
      }
      return { reply: replyText(message), tokensUsed: tokensOf(message), outputTokens: message.usage.output_tokens };
    },
  };
}

/**
 * Any structured reply (tags, extraction), one Claude call with structured
 * JSON output. A reply cut off at the token limit is returned as it is:
 * the caller's validation reports it.
 */
export function createClaudeStructured(
  config: AnthropicConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): StructuredProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async complete(request: StructuredRequest) {
      const message = await sendStructured(config, tuning, request);
      if (message.stop_reason === "refusal") {
        const category = message.stop_details?.category;
        throw new AiRefusedError(`Claude declined the request${category ? ` (${category})` : ""}`);
      }
      return { reply: replyText(message), tokensUsed: tokensOf(message), outputTokens: message.usage.output_tokens };
    },
  };
}
