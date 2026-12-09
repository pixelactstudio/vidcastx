/** One timed piece of a transcript. Times are in seconds from the start of the video. */
export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

/** What a speech-to-text provider returns for one audio file. */
export interface TranscriptionResult {
  /** ISO 639-1 code when known, otherwise `und`. */
  language: string;
  text: string;
  segments: TranscriptSegment[];
  /** Audio length in seconds, when the provider reports it. */
  durationSeconds: number | null;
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

export interface TranscriptionProvider {
  readonly name: string;
  transcribe: (audio: Uint8Array, filename: string) => Promise<TranscriptionResult>;
}

/** What an insights provider works from. */
export interface InsightsInput {
  title: string;
  durationSeconds: number;
  segments: TranscriptSegment[];
}

export interface InsightsProvider {
  readonly name: string;
  readonly model: string;
  generate: (input: InsightsInput) => Promise<{ insights: VideoInsights; tokensUsed: number | null }>;
}

export interface EmbeddingsProvider {
  readonly name: string;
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
}

export interface TranslationProvider {
  readonly name: string;
  readonly model: string;
  /** The model's raw reply for one batch; `translateCues` checks it and retries. */
  translate: (batch: TranslationBatch) => Promise<{ reply: string; tokensUsed: number | null }>;
}
