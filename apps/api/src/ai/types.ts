/** One timed piece of a transcript. Times are in seconds from the start of the video. */
export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

/** What a speech-to-text provider returns for one audio file. */
export interface TranscriptionResult {
  /** BCP 47 language tag when known, otherwise `und`. */
  language: string;
  text: string;
  segments: TranscriptSegment[];
  /** Audio length in seconds, when the provider reports it. */
  durationSeconds: number | null;
  /** 0 to 1: how sure the model was of its words, when it says. */
  confidence?: number | null;
}

/** A chapter marker. `start` is in whole seconds. */
export interface Chapter {
  start: number;
  title: string;
}

/** Chapters and summary generated from a transcript. */
export interface VideoInsights {
  shortSummary: string;
  summary: string;
  keyPoints: string[];
  topics: string[];
  chapters: Chapter[];
}

export interface TranscribeOptions {
  /** Spoken language (BCP 47) to tell the model; absent or null lets it detect the language. */
  language?: string | null;
  /** Names and terms to expect, for models that take a prompt. */
  keywords?: readonly string[];
  /** Length of the audio when known, for models that report none. */
  durationSeconds?: number;
}

export interface TranscriptionProvider {
  readonly name: string;
  transcribe: (audio: Uint8Array, filename: string, options?: TranscribeOptions) => Promise<TranscriptionResult>;
}

/** What an insights provider works from. */
export interface InsightsInput {
  title: string;
  durationSeconds: number;
  segments: TranscriptSegment[];
  /** The organization's own instructions (Settings → AI), followed where they do not conflict with the task. */
  instructions?: string | null;
}

export interface InsightsProvider {
  readonly name: string;
  readonly model: string;
  generate: (
    input: InsightsInput,
  ) => Promise<{ insights: VideoInsights; tokensUsed: number | null; outputTokens?: number | null }>;
}

export interface EmbeddingsProvider {
  readonly name: string;
  /** The model behind the vectors, recorded on every stored one so models are never compared. */
  readonly model: string;
  /** One vector per input, in order. */
  embed: (inputs: string[]) => Promise<{ vectors: number[][]; tokensUsed: number | null }>;
}

/** One caption cue sent for translation. `id` is its 1-based position in the track. */
export interface TranslationCue {
  id: number;
  text: string;
}

/** One batch of cues to translate from `sourceLanguage` into `targetLanguage` (BCP 47 tags). */
export interface TranslationBatch {
  sourceLanguage: string;
  targetLanguage: string;
  cues: TranslationCue[];
  /** Names and terms to keep as written. */
  keywords?: readonly string[];
}

export interface TranslationProvider {
  readonly name: string;
  readonly model: string;
  /** The model's raw reply for one batch; `translateCues` checks it and retries. */
  translate: (
    batch: TranslationBatch,
  ) => Promise<{ reply: string; tokensUsed: number | null; outputTokens?: number | null }>;
}

/** One LLM call whose reply must follow `schema` (tags, extraction). */
export interface StructuredRequest {
  system: string;
  user: string;
  /** JSON Schema in the subset structured outputs accept: closed objects, every property required. */
  schema: Readonly<Record<string, unknown>>;
}

export interface StructuredReply {
  /** The model's raw reply; the caller parses and checks it. */
  reply: string;
  /** Every token of the call, read and written. */
  tokensUsed: number | null;
  /** Of `tokensUsed`, the ones the model wrote, when the provider says. */
  outputTokens: number | null;
}

export interface StructuredProvider {
  readonly name: string;
  readonly model: string;
  complete: (request: StructuredRequest) => Promise<StructuredReply>;
}
