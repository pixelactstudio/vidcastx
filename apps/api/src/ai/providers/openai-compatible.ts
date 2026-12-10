import { z } from "zod";

import type { OpenAiCompatibleConfig } from "../config";
import type {
  EmbeddingsProvider,
  InsightsInput,
  InsightsProvider,
  TranscriptionProvider,
  TranscriptSegment,
  TranslationProvider,
  VideoInsights,
} from "../types";
import {
  INSIGHTS_JSON_SCHEMA,
  INSIGHTS_SYSTEM_PROMPT,
  InsightsFormatError,
  insightsUserPrompt,
  parseInsights,
} from "../insights";
import { TRANSLATION_JSON_SCHEMA, TRANSLATION_SYSTEM_PROMPT, translationUserPrompt } from "../translation";
import { AiProviderError, describeErrorResponse } from "./errors";

/** The width of `transcript_embedding.embedding`. */
export const EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_BATCH_SIZE = 64;
const TRANSCRIPTION_TIMEOUT_MS = 10 * 60 * 1000;
const EMBEDDINGS_TIMEOUT_MS = 60 * 1000;
// Local models on a CPU can take minutes for a long transcript.
const CHAT_TIMEOUT_MS = 10 * 60 * 1000;
const PROVIDER = "openai-compatible";

/** Whisper reports some languages by name; map the common ones to ISO 639-1. */
const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  english: "en",
  spanish: "es",
  french: "fr",
  german: "de",
  italian: "it",
  portuguese: "pt",
  dutch: "nl",
  russian: "ru",
  ukrainian: "uk",
  polish: "pl",
  turkish: "tr",
  arabic: "ar",
  hindi: "hi",
  chinese: "zh",
  japanese: "ja",
  korean: "ko",
  indonesian: "id",
  vietnamese: "vi",
  swedish: "sv",
  danish: "da",
  norwegian: "no",
  finnish: "fi",
};

/** An ISO 639-1 code for the provider's language label, or `und` when unknown. */
export function normalizeLanguage(raw: string | undefined): string {
  const value = raw?.trim().toLowerCase() ?? "";
  if (/^[a-z]{2}$/.test(value)) return value;
  return LANGUAGE_NAMES[value] ?? "und";
}

const TranscriptionResponse = z.object({
  text: z.string(),
  language: z.string().optional(),
  duration: z.number().optional(),
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).optional(),
});

const EmbeddingsResponse = z.object({
  data: z.array(z.object({ index: z.number(), embedding: z.array(z.number()) })),
  usage: z.object({ total_tokens: z.number() }).optional(),
});

const ChatCompletionResponse = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable() }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: z.object({ total_tokens: z.number() }).nullable().optional(),
});

function authHeaders(config: OpenAiCompatibleConfig): Record<string, string> {
  return config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {};
}

async function readJson<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  if (!response.ok) throw new AiProviderError(PROVIDER, response.status, await describeErrorResponse(response));
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new AiProviderError(PROVIDER, response.status, `Unexpected ${what} response: ${parsed.error.message}`);
  }
  return parsed.data;
}

/** Speech-to-text through `POST {base}/audio/transcriptions` (OpenAI, or a local Whisper server). */
export function createOpenAiTranscription(config: OpenAiCompatibleConfig): TranscriptionProvider {
  return {
    name: PROVIDER,
    async transcribe(audio, filename) {
      const form = new FormData();
      // Copying into a new Uint8Array gives a plain ArrayBuffer, which DOM typings require of a BlobPart.
      form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), filename);
      form.append("model", config.model);
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");

      const response = await fetch(`${config.baseUrl}/audio/transcriptions`, {
        method: "POST",
        headers: authHeaders(config),
        body: form,
        signal: AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS),
      });
      const body = await readJson(response, TranscriptionResponse, "transcription");

      const segments: TranscriptSegment[] = body.segments
        ? body.segments.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() }))
        : [{ start: 0, end: body.duration ?? 0, text: body.text.trim() }];
      return {
        language: normalizeLanguage(body.language),
        text: body.text.trim(),
        segments: segments.filter((s) => s.text !== ""),
        durationSeconds: body.duration ?? null,
      };
    },
  };
}

/** Embeddings through `POST {base}/embeddings`, in batches; every vector must have 1536 dimensions. */
export function createOpenAiEmbeddings(config: OpenAiCompatibleConfig): EmbeddingsProvider {
  // Only the text-embedding-3 family takes `dimensions`; other servers may reject the field.
  const dimensions = config.model.startsWith("text-embedding-3") ? { dimensions: EMBEDDING_DIMENSIONS } : {};

  async function embedBatch(inputs: string[]) {
    const response = await fetch(`${config.baseUrl}/embeddings`, {
      method: "POST",
      headers: { ...authHeaders(config), "content-type": "application/json" },
      body: JSON.stringify({ model: config.model, input: inputs, ...dimensions }),
      signal: AbortSignal.timeout(EMBEDDINGS_TIMEOUT_MS),
    });
    const body = await readJson(response, EmbeddingsResponse, "embeddings");
    const vectors = body.data.toSorted((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vectors.length !== inputs.length) {
      throw new AiProviderError(PROVIDER, response.status, `Expected ${String(inputs.length)} embeddings`);
    }
    if (vectors.some((v) => v.length !== EMBEDDING_DIMENSIONS)) {
      throw new AiProviderError(
        PROVIDER,
        response.status,
        `Model ${config.model} must return ${String(EMBEDDING_DIMENSIONS)}-dimension embeddings`,
      );
    }
    return { vectors, tokens: body.usage?.total_tokens ?? null };
  }

  return {
    name: PROVIDER,
    async embed(inputs) {
      const vectors: number[][] = [];
      let tokensUsed: number | null = null;
      for (let offset = 0; offset < inputs.length; offset += EMBEDDING_BATCH_SIZE) {
        const batch = await embedBatch(inputs.slice(offset, offset + EMBEDDING_BATCH_SIZE));
        vectors.push(...batch.vectors);
        if (batch.tokens !== null) tokensUsed = (tokensUsed ?? 0) + batch.tokens;
      }
      return { vectors, tokensUsed };
    },
  };
}

/** Without native structured outputs, the schema travels in the prompt and the server is asked for a JSON object. */
const INSIGHTS_JSON_INSTRUCTIONS = [
  INSIGHTS_SYSTEM_PROMPT,
  "",
  "Reply with only a JSON object, no other text. It must follow this JSON Schema:",
  JSON.stringify(INSIGHTS_JSON_SCHEMA),
].join("\n");

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * One `POST {base}/chat/completions` call asking for a JSON object. A reply
 * cut off at the token limit is incomplete JSON, which the caller's
 * validation reports.
 */
async function jsonChat(
  config: OpenAiCompatibleConfig,
  messages: ChatMessage[],
): Promise<{ reply: string; tokens: number | null }> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { ...authHeaders(config), "content-type": "application/json" },
    body: JSON.stringify({ model: config.model, messages, response_format: { type: "json_object" } }),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  });
  const body = await readJson(response, ChatCompletionResponse, "chat completion");
  return { reply: body.choices[0]?.message.content ?? "", tokens: body.usage?.total_tokens ?? null };
}

function repairPrompt(error: InsightsFormatError): string {
  return [
    `That reply cannot be used: ${error.message}`,
    "Reply again with only the corrected JSON object. It must follow the JSON Schema given above, with every property present.",
  ].join("\n");
}

function addTokens(total: number | null, more: number | null): number | null {
  return more === null ? total : (total ?? 0) + more;
}

type Attempt =
  | { insights: VideoInsights; tokens: number | null }
  | { error: InsightsFormatError; reply: string; tokens: number | null };

/**
 * Chapters and summary through `POST {base}/chat/completions` (Ollama, vLLM,
 * OpenAI or any compatible server). The reply is validated with the same
 * schema as Claude's; an invalid reply gets one repair attempt.
 */
export function createOpenAiInsights(config: OpenAiCompatibleConfig): InsightsProvider {
  async function attempt(messages: ChatMessage[], input: InsightsInput): Promise<Attempt> {
    const { reply, tokens } = await jsonChat(config, messages);
    try {
      return { insights: parseInsights(reply, input.durationSeconds), tokens };
    } catch (error) {
      if (error instanceof InsightsFormatError) return { error, reply, tokens };
      throw error;
    }
  }

  return {
    name: PROVIDER,
    model: config.model,
    async generate(input) {
      const messages: ChatMessage[] = [
        { role: "system", content: INSIGHTS_JSON_INSTRUCTIONS },
        { role: "user", content: insightsUserPrompt(input) },
      ];
      const first = await attempt(messages, input);
      if ("insights" in first) return { insights: first.insights, tokensUsed: first.tokens };

      console.warn(`[ai] ${config.model} returned invalid insights, asking it to repair them: ${first.error.message}`);
      const second = await attempt(
        [
          ...messages,
          { role: "assistant", content: first.reply },
          { role: "user", content: repairPrompt(first.error) },
        ],
        input,
      );
      const tokensUsed = addTokens(first.tokens, second.tokens);
      if ("insights" in second) return { insights: second.insights, tokensUsed };
      throw new InsightsFormatError(
        `${PROVIDER}: model ${config.model} returned invalid insights twice: ${second.error.message}`,
        { cause: second.error },
      );
    },
  };
}

const TRANSLATION_JSON_INSTRUCTIONS = [
  TRANSLATION_SYSTEM_PROMPT,
  "",
  "Reply with only a JSON object, no other text. It must follow this JSON Schema:",
  JSON.stringify(TRANSLATION_JSON_SCHEMA),
].join("\n");

/** Caption translation through `POST {base}/chat/completions`, one call per batch. */
export function createOpenAiTranslation(config: OpenAiCompatibleConfig): TranslationProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async translate(batch) {
      const { reply, tokens } = await jsonChat(config, [
        { role: "system", content: TRANSLATION_JSON_INSTRUCTIONS },
        { role: "user", content: translationUserPrompt(batch) },
      ]);
      return { reply, tokensUsed: tokens };
    },
  };
}
