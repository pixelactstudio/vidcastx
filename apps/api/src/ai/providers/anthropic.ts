import { z } from "zod";

import type { AnthropicConfig } from "../config";
import type { InsightsProvider } from "../types";
import { formatTranscriptForPrompt, INSIGHTS_JSON_SCHEMA, InsightsFormatError, parseInsights } from "../insights";
import { AiProviderError, describeErrorResponse } from "./errors";

const PROVIDER = "anthropic";
const API_VERSION = "2026-10-21";
const MAX_TOKENS = 16_000;
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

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

const SYSTEM_PROMPT = [
  "You write chapters and a summary for a video from its timestamped transcript.",
  "Chapters mark where the topic changes: usually one every few minutes, fewer for short videos, never more than one per 30 seconds.",
  "Each chapter's start_seconds is the time of the transcript line where it begins; the first chapter starts at 0.",
  "Titles are short (2 to 6 words) and specific. Summaries describe what the video covers, in the language of the transcript.",
  "Use only what the transcript says.",
].join("\n");

/** Claude declined to answer (`stop_reason: "refusal"`), fallbacks included. */
export class InsightsRefusedError extends Error {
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

function durationLabel(seconds: number): string {
  return `${String(Math.floor(seconds / 60))} min ${String(Math.round(seconds % 60))} s`;
}

/** Chapters and summary in one Claude call with structured JSON output. */
export function createClaudeInsights(config: AnthropicConfig): InsightsProvider {
  const fallbacks = FALLBACK_MODELS.has(config.model);

  return {
    name: PROVIDER,
    model: config.model,
    async generate({ title, durationSeconds, segments }) {
      const prompt = [
        `Title: ${title}`,
        `Duration: ${durationLabel(durationSeconds)} (${String(Math.round(durationSeconds))} seconds)`,
        "",
        "<transcript>",
        formatTranscriptForPrompt(segments),
        "</transcript>",
      ].join("\n");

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
          max_tokens: MAX_TOKENS,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
          output_config: { format: { type: "json_schema", schema: INSIGHTS_JSON_SCHEMA } },
          ...(fallbacks ? { fallbacks: "default" } : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new AiProviderError(PROVIDER, response.status, await describeErrorResponse(response));

      const parsed = MessageResponse.safeParse(await response.json());
      if (!parsed.success) {
        throw new AiProviderError(PROVIDER, response.status, `Unexpected response: ${parsed.error.message}`);
      }
      const message = parsed.data;
      if (message.stop_reason === "refusal") {
        throw new InsightsRefusedError(message.stop_details?.category ?? null);
      }
      if (message.stop_reason === "max_tokens") throw new InsightsFormatError("Insights reply was cut off");

      const text = message.content
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("");
      return {
        insights: parseInsights(text, durationSeconds),
        tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
      };
    },
  };
}
