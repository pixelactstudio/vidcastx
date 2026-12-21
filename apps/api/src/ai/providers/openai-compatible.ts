import { z } from "zod";

import type { AiTuning, OpenAiCompatibleConfig } from "../config";
import type {
  EmbeddingsProvider,
  InsightsInput,
  InsightsProvider,
  StructuredProvider,
  TranscriptionProvider,
  TranscriptSegment,
  TranslationProvider,
  VideoInsights,
} from "../types";
import { DEFAULT_AI_TUNING } from "../config";
import {
  INSIGHTS_JSON_SCHEMA,
  INSIGHTS_SYSTEM_PROMPT,
  InsightsFormatError,
  insightsUserPrompt,
  parseInsights,
  withOrganizationInstructions,
} from "../insights";
import { normalizeLanguage, sttLanguageHint } from "../languages";
import { TRANSLATION_JSON_SCHEMA, TRANSLATION_SYSTEM_PROMPT, translationUserPrompt } from "../translation";
import { AiProviderError, providerErrorFrom } from "./errors";

/**
 * The width of `transcript_embedding.embedding`. A model with fewer
 * dimensions (nomic-embed-text 768, bge-m3 1024) is zero-padded to it:
 * padding changes no cosine distance, so its vectors still compare exactly
 * among themselves. Search only compares vectors of the same model.
 */
export const EMBEDDING_DIMENSIONS = 1536;

/** `vector` zero-padded to `EMBEDDING_DIMENSIONS`. */
export function padEmbedding(vector: number[]): number[] {
  if (vector.length >= EMBEDDING_DIMENSIONS) return vector;
  return [...vector, ...Array.from({ length: EMBEDDING_DIMENSIONS - vector.length }, () => 0)];
}
const EMBEDDING_BATCH_SIZE = 64;
const PROVIDER = "openai-compatible";

/** Segments Whisper itself would drop: probably no speech, and decoded with low confidence (music, silence). */
const NO_SPEECH_THRESHOLD = 0.6;
const LOW_LOGPROB_THRESHOLD = -1;

/**
 * Models that answer `json` only, without segment timestamps (OpenAI's
 * gpt-4o transcribe family). Their text is split into timed segments here.
 */
export function returnsSegments(model: string): boolean {
  return !/^gpt-4o(-mini)?-transcribe/.test(model);
}

/**
 * Sentences of `text` laid over `[0, duration)` in proportion to their
 * length: for models that return no timestamps, so captions and search
 * still point near the right moment.
 */
export function segmentsFromText(text: string, durationSeconds: number): TranscriptSegment[] {
  const sentences = (text.match(/[^.!?。！？]+[.!?。！？]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
  const total = sentences.reduce((sum, sentence) => sum + sentence.length, 0);
  if (total === 0 || durationSeconds <= 0)
    return text.trim() ? [{ start: 0, end: durationSeconds, text: text.trim() }] : [];
  let start = 0;
  return sentences.map((sentence) => {
    const end = start + (durationSeconds * sentence.length) / total;
    const segment = { start, end, text: sentence };
    start = end;
    return segment;
  });
}

const TranscriptionResponse = z.object({
  text: z.string(),
  language: z.string().optional(),
  duration: z.number().optional(),
  segments: z
    .array(
      z.object({
        start: z.number(),
        end: z.number(),
        text: z.string(),
        no_speech_prob: z.number().optional(),
        avg_logprob: z.number().optional(),
      }),
    )
    .optional(),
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
  usage: z.object({ total_tokens: z.number(), completion_tokens: z.number().optional() }).nullable().optional(),
});

/**
 * How sure Whisper was, 0 to 1: the likelihood behind each segment's
 * average token log-probability, weighted by the segment's length. Null when
 * the model reports none.
 */
export function confidenceOf(
  segments: readonly { start: number; end: number; avg_logprob?: number | undefined }[],
): number | null {
  let weighted = 0;
  let seconds = 0;
  for (const segment of segments) {
    const length = segment.end - segment.start;
    if (segment.avg_logprob === undefined || length <= 0) continue;
    weighted += Math.exp(Math.min(0, segment.avg_logprob)) * length;
    seconds += length;
  }
  return seconds > 0 ? weighted / seconds : null;
}

function authHeaders(config: OpenAiCompatibleConfig): Record<string, string> {
  return config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {};
}

async function readJson<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  if (!response.ok) throw await providerErrorFrom(PROVIDER, response);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new AiProviderError(PROVIDER, response.status, `Unexpected ${what} response: ${parsed.error.message}`);
  }
  return parsed.data;
}

/** Speech-to-text through `POST {base}/audio/transcriptions` (OpenAI, or a local Whisper server). */
export function createOpenAiTranscription(
  config: OpenAiCompatibleConfig,
  tuning: Pick<AiTuning, "sttTimeoutMs"> = DEFAULT_AI_TUNING,
): TranscriptionProvider {
  const timed = returnsSegments(config.model);
  return {
    name: PROVIDER,
    async transcribe(audio, filename, options = {}) {
      const form = new FormData();
      // Copying into a new Uint8Array gives a plain ArrayBuffer, which DOM typings require of a BlobPart.
      form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), filename);
      form.append("model", config.model);
      if (timed) {
        form.append("response_format", "verbose_json");
        form.append("timestamp_granularities[]", "segment");
      } else {
        form.append("response_format", "json");
      }
      if (options.language) form.append("language", sttLanguageHint(options.language));
      if (options.keywords?.length) form.append("prompt", options.keywords.join(", "));

      const response = await fetch(`${config.baseUrl}/audio/transcriptions`, {
        method: "POST",
        headers: authHeaders(config),
        body: form,
        signal: AbortSignal.timeout(tuning.sttTimeoutMs),
      });
      const body = await readJson(response, TranscriptionResponse, "transcription");
      const duration = body.duration ?? options.durationSeconds ?? null;

      const segments: TranscriptSegment[] = body.segments
        ? body.segments
            // Whisper's own hallucination filter: "Thanks for watching" over music or silence.
            .filter(
              (s) => !((s.no_speech_prob ?? 0) > NO_SPEECH_THRESHOLD && (s.avg_logprob ?? 0) < LOW_LOGPROB_THRESHOLD),
            )
            .map((s) => ({ start: s.start, end: s.end, text: s.text.trim() }))
        : segmentsFromText(body.text, duration ?? 0);
      const kept = segments.filter((s) => s.text !== "");
      return {
        language: body.language ? normalizeLanguage(body.language) : (options.language ?? "und"),
        text: body.segments ? kept.map((s) => s.text).join(" ") : body.text.trim(),
        segments: kept,
        durationSeconds: duration,
        confidence: confidenceOf(body.segments ?? []),
      };
    },
  };
}

/**
 * Embeddings through `POST {base}/embeddings`, in batches. Vectors may have
 * at most 1536 dimensions; shorter ones are zero-padded (`padEmbedding`).
 */
export function createOpenAiEmbeddings(
  config: OpenAiCompatibleConfig,
  tuning: Pick<AiTuning, "embeddingsTimeoutMs"> = DEFAULT_AI_TUNING,
): EmbeddingsProvider {
  // Only the text-embedding-3 family takes `dimensions`; other servers may reject the field.
  const dimensions = config.model.startsWith("text-embedding-3") ? { dimensions: EMBEDDING_DIMENSIONS } : {};

  async function embedBatch(inputs: string[]) {
    const response = await fetch(`${config.baseUrl}/embeddings`, {
      method: "POST",
      headers: { ...authHeaders(config), "content-type": "application/json" },
      body: JSON.stringify({ model: config.model, input: inputs, ...dimensions }),
      signal: AbortSignal.timeout(tuning.embeddingsTimeoutMs),
    });
    const body = await readJson(response, EmbeddingsResponse, "embeddings");
    const vectors = body.data.toSorted((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vectors.length !== inputs.length) {
      throw new AiProviderError(PROVIDER, response.status, `Expected ${String(inputs.length)} embeddings`);
    }
    if (vectors.some((v) => v.length === 0 || v.length > EMBEDDING_DIMENSIONS)) {
      throw new AiProviderError(
        PROVIDER,
        response.status,
        `Model ${config.model} must return embeddings of 1 to ${String(EMBEDDING_DIMENSIONS)} dimensions`,
      );
    }
    return { vectors: vectors.map((vector) => padEmbedding(vector)), tokens: body.usage?.total_tokens ?? null };
  }

  return {
    name: PROVIDER,
    model: config.model,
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
function jsonInstructions(system: string, schema: Readonly<Record<string, unknown>>): string {
  return [
    system,
    "",
    "Reply with only a JSON object, no other text. It must follow this JSON Schema:",
    JSON.stringify(schema),
  ].join("\n");
}

type ChatTuning = Pick<AiTuning, "llmTimeoutMs" | "llmMaxTokens">;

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
  tuning: ChatTuning,
  messages: ChatMessage[],
): Promise<{ reply: string; tokens: number | null; outputTokens: number | null }> {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { ...authHeaders(config), "content-type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      messages,
      max_tokens: tuning.llmMaxTokens,
      response_format: { type: "json_object" },
    }),
    // Local models on a CPU can take minutes for a long transcript.
    signal: AbortSignal.timeout(tuning.llmTimeoutMs),
  });
  const body = await readJson(response, ChatCompletionResponse, "chat completion");
  return {
    reply: body.choices[0]?.message.content ?? "",
    tokens: body.usage?.total_tokens ?? null,
    outputTokens: body.usage?.completion_tokens ?? null,
  };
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
  | { insights: VideoInsights; tokens: number | null; outputTokens: number | null }
  | { error: InsightsFormatError; reply: string; tokens: number | null; outputTokens: number | null };

/**
 * Chapters and summary through `POST {base}/chat/completions` (Ollama, vLLM,
 * OpenAI or any compatible server). The reply is validated with the same
 * schema as Claude's; an invalid reply gets one repair attempt.
 */
export function createOpenAiInsights(
  config: OpenAiCompatibleConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): InsightsProvider {
  async function attempt(messages: ChatMessage[], input: InsightsInput): Promise<Attempt> {
    const { reply, tokens, outputTokens } = await jsonChat(config, tuning, messages);
    try {
      return { insights: parseInsights(reply, input.durationSeconds), tokens, outputTokens };
    } catch (error) {
      if (error instanceof InsightsFormatError) return { error, reply, tokens, outputTokens };
      throw error;
    }
  }

  return {
    name: PROVIDER,
    model: config.model,
    async generate(input) {
      const messages: ChatMessage[] = [
        {
          role: "system",
          content: jsonInstructions(
            withOrganizationInstructions(INSIGHTS_SYSTEM_PROMPT, input.instructions),
            INSIGHTS_JSON_SCHEMA,
          ),
        },
        { role: "user", content: insightsUserPrompt(input) },
      ];
      const first = await attempt(messages, input);
      if ("insights" in first) {
        return { insights: first.insights, tokensUsed: first.tokens, outputTokens: first.outputTokens };
      }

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
      const outputTokens = addTokens(first.outputTokens, second.outputTokens);
      if ("insights" in second) return { insights: second.insights, tokensUsed, outputTokens };
      throw new InsightsFormatError(
        `${PROVIDER}: model ${config.model} returned invalid insights twice: ${second.error.message}`,
        { cause: second.error },
      );
    },
  };
}

const TRANSLATION_JSON_INSTRUCTIONS = jsonInstructions(TRANSLATION_SYSTEM_PROMPT, TRANSLATION_JSON_SCHEMA);

/** Caption translation through `POST {base}/chat/completions`, one call per batch. */
export function createOpenAiTranslation(
  config: OpenAiCompatibleConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): TranslationProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async translate(batch) {
      const { reply, tokens, outputTokens } = await jsonChat(config, tuning, [
        { role: "system", content: TRANSLATION_JSON_INSTRUCTIONS },
        { role: "user", content: translationUserPrompt(batch) },
      ]);
      return { reply, tokensUsed: tokens, outputTokens };
    },
  };
}

/** Any structured reply (tags, extraction) through `POST {base}/chat/completions`, the schema in the prompt. */
export function createOpenAiStructured(
  config: OpenAiCompatibleConfig,
  tuning: ChatTuning = DEFAULT_AI_TUNING,
): StructuredProvider {
  return {
    name: PROVIDER,
    model: config.model,
    async complete(request) {
      const { reply, tokens, outputTokens } = await jsonChat(config, tuning, [
        { role: "system", content: jsonInstructions(request.system, request.schema) },
        { role: "user", content: request.user },
      ]);
      return { reply, tokensUsed: tokens, outputTokens };
    },
  };
}
