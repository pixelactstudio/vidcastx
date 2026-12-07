import { z } from "zod";

import type { OpenAiCompatibleConfig } from "../config";
import type { EmbeddingsProvider, TranscriptionProvider, TranscriptSegment } from "../types";
import { AiProviderError, describeErrorResponse } from "./errors";

/** The width of `transcript_embedding.embedding`. */
export const EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_BATCH_SIZE = 64;
const TRANSCRIPTION_TIMEOUT_MS = 10 * 60 * 1000;
const EMBEDDINGS_TIMEOUT_MS = 60 * 1000;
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
