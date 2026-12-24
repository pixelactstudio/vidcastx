import { z } from "zod";

import type { CaptionCue } from "./webvtt";

const OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_STT_MODEL = "whisper-1";
/** A chunk is a few seconds of audio: a provider that takes longer than this is too slow for live anyway. */
const TRANSCRIBE_TIMEOUT_MS = 20_000;
/** Characters of the previous chunk's text sent as `prompt`, so words cut at a chunk boundary read on. */
const PROMPT_CHARS = 200;

/**
 * The speech-to-text provider, from the same `AI_STT_*` variables as the API
 * (`apps/api/src/ai/config.ts`): on when a key or a base URL is set, OpenAI's
 * API and `whisper-1` unless told otherwise. `apiKey` is null for a local
 * server that needs none.
 */
export interface SttConfig {
  baseUrl: string;
  apiKey: string | null;
  model: string;
}

export interface SttEnv {
  AI_STT_BASE_URL?: string;
  AI_STT_API_KEY?: string;
  AI_STT_MODEL?: string;
}

export function resolveSttConfig(source: SttEnv): SttConfig | null {
  if (!source.AI_STT_BASE_URL && !source.AI_STT_API_KEY) return null;
  return {
    baseUrl: (source.AI_STT_BASE_URL ?? OPENAI_BASE_URL).replace(/\/+$/, ""),
    apiKey: source.AI_STT_API_KEY ?? null,
    model: source.AI_STT_MODEL ?? DEFAULT_STT_MODEL,
  };
}

export interface TranscribeRequest {
  /** WAV audio of one chunk. */
  audio: Buffer;
  /** ISO 639-1 code of the spoken language. */
  language: string;
  /** The previous chunk's text, if any. */
  previousText: string;
  /** The chunk's length in seconds (cues without timing span all of it). */
  duration: number;
}

export interface TranscribeResult {
  text: string;
  cues: CaptionCue[];
}

/** Turns one chunk of audio into timed captions. */
export type Transcriber = (request: TranscribeRequest) => Promise<TranscribeResult>;

/** The provider answered with an error or something unreadable. The message never holds the key. */
export class SttError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SttError";
    this.status = status;
  }
}

const TranscriptionResponse = z.object({
  text: z.string(),
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).optional(),
});

/**
 * OpenAI's `gpt-4o-*transcribe` models answer only `json`, without segment
 * timings; Whisper models (OpenAI's, Groq's, local servers') answer
 * `verbose_json` with them.
 */
export function responseFormatFor(model: string): "json" | "verbose_json" {
  return model.startsWith("gpt-4o") ? "json" : "verbose_json";
}

function transcriptionForm(config: SttConfig, request: TranscribeRequest): FormData {
  const form = new FormData();
  // Copying into a new Uint8Array gives a plain ArrayBuffer, which DOM typings require of a BlobPart.
  form.append("file", new Blob([new Uint8Array(request.audio)], { type: "audio/wav" }), "chunk.wav");
  form.append("model", config.model);
  form.append("language", request.language);
  const format = responseFormatFor(config.model);
  form.append("response_format", format);
  if (format === "verbose_json") form.append("timestamp_granularities[]", "segment");
  const prompt = request.previousText.slice(-PROMPT_CHARS).trim();
  if (prompt !== "") form.append("prompt", prompt);
  return form;
}

async function describeError(response: Response): Promise<string> {
  const text = await response.text().catch((error: unknown) => {
    console.error("[live] Could not read the speech-to-text error body", error);
    return "";
  });
  return `Speech-to-text answered ${String(response.status)}${text ? `: ${text.slice(0, 300)}` : ""}`;
}

/** Speech-to-text through `POST {base}/audio/transcriptions` (OpenAI, Groq, or a local Whisper server). */
export function createTranscriber(config: SttConfig): Transcriber {
  return async (request) => {
    const response = await fetch(`${config.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {},
      body: transcriptionForm(config, request),
      signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
    });
    if (!response.ok) throw new SttError(response.status, await describeError(response));
    const parsed = TranscriptionResponse.safeParse(await response.json());
    if (!parsed.success) throw new SttError(response.status, `Unexpected transcription: ${parsed.error.message}`);

    const text = parsed.data.text.trim();
    const cues = parsed.data.segments
      ? parsed.data.segments.map((segment) => ({ start: segment.start, end: segment.end, text: segment.text.trim() }))
      : [{ start: 0, end: request.duration, text }];
    return { text, cues: cues.filter((cue) => cue.text !== "") };
  };
}
