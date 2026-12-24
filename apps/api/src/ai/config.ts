import { isLanguageTag } from "@server/captions/webvtt";

import { env } from "../env";

const OPENAI_BASE_URL = "https://api.openai.com/v1";
const ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const DEFAULT_STT_MODEL = "whisper-1";
const DEFAULT_LLM_MODEL = "claude-sonnet-5-5";
const DEFAULT_EMBEDDINGS_MODEL = "text-embedding-3-small";

/** An OpenAI-compatible endpoint. `apiKey` is null for local servers that need none. */
export interface OpenAiCompatibleConfig {
  baseUrl: string;
  apiKey: string | null;
  model: string;
}

export interface AnthropicConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AnthropicLlmConfig extends AnthropicConfig {
  provider: "anthropic";
}

export interface OpenAiCompatibleLlmConfig extends OpenAiCompatibleConfig {
  provider: "openai-compatible";
}

/** The LLM behind chapters, summaries and caption translation; `provider` is also the name recorded on its AI jobs. */
export type LlmConfig = AnthropicLlmConfig | OpenAiCompatibleLlmConfig;

/** The APIs chapters and summaries can be generated with (`AI_LLM_PROVIDER`). */
export type LlmProvider = LlmConfig["provider"];

/**
 * Pipeline outputs an operator can switch off one by one (`AI_FEATURES`). `insights` is chapters and summary;
 * `tags` and `extraction` also need an organization to turn them on (MKT-43).
 */
export const AI_FEATURES = ["transcript", "insights", "embeddings", "translation", "tags", "extraction"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/** Provider limits an operator can tune; every field has today's value as its default. */
export interface AiTuning {
  /** Abort one speech-to-text request after this long (`AI_STT_TIMEOUT_SECONDS`). */
  sttTimeoutMs: number;
  /** Speech is sent in pieces of at most this many seconds (`AI_STT_CHUNK_SECONDS`). */
  sttChunkSeconds: number;
  /** Abort one LLM request after this long (`AI_LLM_TIMEOUT_SECONDS`). */
  llmTimeoutMs: number;
  /** Most tokens an LLM reply may use (`AI_LLM_MAX_TOKENS`). */
  llmMaxTokens: number;
  /**
   * Transcript tokens one chapters-and-summary prompt may carry
   * (`AI_LLM_CONTEXT_TOKENS`); longer transcripts are summarised in parts
   * first. Null: by provider (Claude 150k, OpenAI-compatible 24k).
   */
  llmContextTokens: number | null;
  /** Caption cues per translation request (`AI_TRANSLATION_BATCH_SIZE`). */
  translationBatchSize: number;
  /** Abort one embeddings request after this long (`AI_EMBEDDINGS_TIMEOUT_SECONDS`). */
  embeddingsTimeoutMs: number;
}

export const DEFAULT_AI_TUNING: AiTuning = {
  sttTimeoutMs: 10 * 60 * 1000,
  sttChunkSeconds: 10 * 60,
  llmTimeoutMs: 10 * 60 * 1000,
  llmMaxTokens: 16_000,
  llmContextTokens: null,
  translationBatchSize: 50,
  embeddingsTimeoutMs: 60 * 1000,
};

/**
 * Unit prices in US dollars the cost estimate uses (AI-18). An unset price
 * counts that part as free: a local model, or a price nobody entered.
 */
export interface AiPrices {
  /** Per minute of audio sent to speech-to-text (`AI_PRICE_STT_PER_MINUTE`). */
  sttPerMinute: number | null;
  /** Per million tokens the LLM reads (`AI_PRICE_LLM_INPUT_PER_MILLION_TOKENS`). */
  llmInputPerMillionTokens: number | null;
  /** Per million tokens the LLM writes (`AI_PRICE_LLM_OUTPUT_PER_MILLION_TOKENS`). */
  llmOutputPerMillionTokens: number | null;
  /** Per million tokens embedded (`AI_PRICE_EMBEDDINGS_PER_MILLION_TOKENS`). */
  embeddingsPerMillionTokens: number | null;
}

export const NO_PRICES: AiPrices = {
  sttPerMinute: null,
  llmInputPerMillionTokens: null,
  llmOutputPerMillionTokens: null,
  embeddingsPerMillionTokens: null,
};

/**
 * The server's monthly AI limits per organization (AI-18): a calendar month
 * (UTC) past either stops new AI runs. An organization may set lower ones.
 */
export interface AiLimits {
  /** Minutes of audio transcribed (`AI_MONTHLY_MINUTES_LIMIT`). */
  monthlyMinutes: number | null;
  /** Estimated spend in US cents (`AI_MONTHLY_COST_LIMIT_USD`). */
  monthlyCostCents: number | null;
}

export const NO_LIMITS: AiLimits = { monthlyMinutes: null, monthlyCostCents: null };

/** Which providers are configured. `null` means that provider is off. */
export interface AiConfig {
  stt: OpenAiCompatibleConfig | null;
  llm: LlmConfig | null;
  embeddings: OpenAiCompatibleConfig | null;
  /**
   * Languages (BCP 47 tags) every transcript's captions are translated
   * into (`AI_CAPTION_LANGUAGES`). Absent or empty means none.
   */
  captionLanguages?: string[];
  /** Outputs the pipeline may produce (`AI_FEATURES`). Absent means all of them. */
  features?: readonly AiFeature[];
  /**
   * `true` (`AI_AUTO_RUN=all`, the default): every ready video is processed.
   * `false` (`none`): only on request (re-run, backfill). Absent means true.
   */
  autoRun?: boolean;
  /** Provider limits; absent fields take `DEFAULT_AI_TUNING`. */
  tuning?: Partial<AiTuning>;
  /** Unit prices of the cost estimate; absent means none. */
  prices?: Partial<AiPrices>;
  /** Monthly limits per organization; absent means none. */
  limits?: Partial<AiLimits>;
}

/** The unit prices in force; unset ones are null. */
export function aiPrices(config: AiConfig): AiPrices {
  return { ...NO_PRICES, ...config.prices };
}

/** The server's limits in force; unset ones are null. */
export function aiServerLimits(config: AiConfig): AiLimits {
  return { ...NO_LIMITS, ...config.limits };
}

/** The tuning in force: the configured values over the defaults. */
export function aiTuning(config: AiConfig): AiTuning {
  return { ...DEFAULT_AI_TUNING, ...config.tuning };
}

function featureOn(config: AiConfig, feature: AiFeature): boolean {
  return config.features?.includes(feature) ?? true;
}

/** The AI settings contradict each other or miss a value; the API refuses to start. */
export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

export interface AiCapabilities {
  transcription: boolean;
  insights: boolean;
  embeddings: boolean;
  /** Caption tracks can be translated on request (an LLM is configured). */
  translation: boolean;
  /** Every run translates the new captions into `captionLanguages`. */
  autoTranslation: boolean;
  /** Tags can be generated for an organization that turns them on. */
  tags: boolean;
  /** A structured extraction can run for an organization that defines one. */
  extraction: boolean;
}

/** The AI variables of `env.ts`, all optional. */
export interface AiEnv {
  AI_STT_BASE_URL?: string;
  AI_STT_API_KEY?: string;
  AI_STT_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  AI_LLM_PROVIDER?: LlmProvider;
  AI_LLM_BASE_URL?: string;
  AI_LLM_API_KEY?: string;
  AI_LLM_MODEL?: string;
  AI_EMBEDDINGS_BASE_URL?: string;
  AI_EMBEDDINGS_API_KEY?: string;
  AI_EMBEDDINGS_MODEL?: string;
  AI_CAPTION_LANGUAGES?: string;
  AI_FEATURES?: string;
  AI_AUTO_RUN?: "all" | "none";
  AI_STT_TIMEOUT_SECONDS?: number;
  AI_STT_CHUNK_SECONDS?: number;
  AI_LLM_TIMEOUT_SECONDS?: number;
  AI_LLM_MAX_TOKENS?: number;
  AI_LLM_CONTEXT_TOKENS?: number;
  AI_TRANSLATION_BATCH_SIZE?: number;
  AI_EMBEDDINGS_TIMEOUT_SECONDS?: number;
  AI_PRICE_STT_PER_MINUTE?: number;
  AI_PRICE_LLM_INPUT_PER_MILLION_TOKENS?: number;
  AI_PRICE_LLM_OUTPUT_PER_MILLION_TOKENS?: number;
  AI_PRICE_EMBEDDINGS_PER_MILLION_TOKENS?: number;
  AI_MONTHLY_MINUTES_LIMIT?: number;
  AI_MONTHLY_COST_LIMIT_USD?: number;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/** On when a key or a base URL is set (a local server may need no key). */
function openAiCompatible(
  baseUrl: string | undefined,
  apiKey: string | undefined,
  model: string | undefined,
  defaultModel: string,
): OpenAiCompatibleConfig | null {
  if (!baseUrl && !apiKey) return null;
  return { baseUrl: trimSlash(baseUrl ?? OPENAI_BASE_URL), apiKey: apiKey ?? null, model: model ?? defaultModel };
}

/**
 * The LLM provider: `AI_LLM_PROVIDER` when set. Otherwise `AI_LLM_BASE_URL`
 * means an OpenAI-compatible server, then an Anthropic key means Claude, then
 * an LLM key alone means OpenAI's own API. `ANTHROPIC_BASE_URL` only moves
 * Claude's address and never selects a provider.
 */
function llmProvider(source: AiEnv): LlmProvider | null {
  if (source.AI_LLM_PROVIDER) return source.AI_LLM_PROVIDER;
  if (source.AI_LLM_BASE_URL) return "openai-compatible";
  if (source.ANTHROPIC_API_KEY) return "anthropic";
  if (source.AI_LLM_API_KEY) return "openai-compatible";
  return null;
}

function anthropicLlm(source: AiEnv): AnthropicLlmConfig {
  if (!source.ANTHROPIC_API_KEY) throw new AiConfigError("AI_LLM_PROVIDER=anthropic needs ANTHROPIC_API_KEY");
  return {
    provider: "anthropic",
    baseUrl: trimSlash(source.ANTHROPIC_BASE_URL ?? ANTHROPIC_BASE_URL),
    apiKey: source.ANTHROPIC_API_KEY,
    model: source.AI_LLM_MODEL ?? DEFAULT_LLM_MODEL,
  };
}

function openAiCompatibleLlm(source: AiEnv): OpenAiCompatibleLlmConfig {
  if (!source.AI_LLM_BASE_URL && !source.AI_LLM_API_KEY) {
    throw new AiConfigError("An OpenAI-compatible LLM needs AI_LLM_BASE_URL or AI_LLM_API_KEY");
  }
  if (!source.AI_LLM_MODEL) {
    throw new AiConfigError("An OpenAI-compatible LLM needs AI_LLM_MODEL, the model name the server expects");
  }
  return {
    provider: "openai-compatible",
    baseUrl: trimSlash(source.AI_LLM_BASE_URL ?? OPENAI_BASE_URL),
    apiKey: source.AI_LLM_API_KEY ?? null,
    model: source.AI_LLM_MODEL,
  };
}

function resolveLlm(source: AiEnv): LlmConfig | null {
  switch (llmProvider(source)) {
    case "anthropic": {
      return anthropicLlm(source);
    }
    case "openai-compatible": {
      return openAiCompatibleLlm(source);
    }
    case null: {
      return null;
    }
  }
}

/** `AI_CAPTION_LANGUAGES` (`es, fr,de`) as distinct language tags, in order. */
function captionLanguages(value: string | undefined): string[] {
  const languages = [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((language) => language.trim())
        .filter(Boolean),
    ),
  ];
  const invalid = languages.find((language) => !isLanguageTag(language));
  if (invalid !== undefined) {
    throw new AiConfigError(`AI_CAPTION_LANGUAGES: "${invalid}" is not a language tag such as es or pt-BR`);
  }
  return languages;
}

/** `AI_FEATURES` (`transcript,embeddings`) as features; unset means all of them. */
function features(value: string | undefined): AiFeature[] {
  if (value === undefined) return [...AI_FEATURES];
  const names = value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const unknown = names.find((name) => !(AI_FEATURES as readonly string[]).includes(name));
  if (unknown !== undefined) {
    throw new AiConfigError(`AI_FEATURES: "${unknown}" is not one of ${AI_FEATURES.join(", ")}`);
  }
  return AI_FEATURES.filter((feature) => names.includes(feature));
}

function seconds(value: number | undefined): number | undefined {
  return value === undefined ? undefined : value * 1000;
}

/** The tuning variables that are set; the others keep their defaults. */
function tuning(source: AiEnv): Partial<AiTuning> {
  const entries: [keyof AiTuning, number | undefined][] = [
    ["sttTimeoutMs", seconds(source.AI_STT_TIMEOUT_SECONDS)],
    ["sttChunkSeconds", source.AI_STT_CHUNK_SECONDS],
    ["llmTimeoutMs", seconds(source.AI_LLM_TIMEOUT_SECONDS)],
    ["llmMaxTokens", source.AI_LLM_MAX_TOKENS],
    ["llmContextTokens", source.AI_LLM_CONTEXT_TOKENS],
    ["translationBatchSize", source.AI_TRANSLATION_BATCH_SIZE],
    ["embeddingsTimeoutMs", seconds(source.AI_EMBEDDINGS_TIMEOUT_SECONDS)],
  ];
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

function prices(source: AiEnv): Partial<AiPrices> {
  const entries: [keyof AiPrices, number | undefined][] = [
    ["sttPerMinute", source.AI_PRICE_STT_PER_MINUTE],
    ["llmInputPerMillionTokens", source.AI_PRICE_LLM_INPUT_PER_MILLION_TOKENS],
    ["llmOutputPerMillionTokens", source.AI_PRICE_LLM_OUTPUT_PER_MILLION_TOKENS],
    ["embeddingsPerMillionTokens", source.AI_PRICE_EMBEDDINGS_PER_MILLION_TOKENS],
  ];
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

function limits(source: AiEnv): Partial<AiLimits> {
  const entries: [keyof AiLimits, number | undefined][] = [
    ["monthlyMinutes", source.AI_MONTHLY_MINUTES_LIMIT],
    [
      "monthlyCostCents",
      source.AI_MONTHLY_COST_LIMIT_USD === undefined ? undefined : Math.round(source.AI_MONTHLY_COST_LIMIT_USD * 100),
    ],
  ];
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

/** Turn the AI environment variables into provider configuration. */
export function resolveAiConfig(source: AiEnv): AiConfig {
  return {
    stt: openAiCompatible(source.AI_STT_BASE_URL, source.AI_STT_API_KEY, source.AI_STT_MODEL, DEFAULT_STT_MODEL),
    llm: resolveLlm(source),
    embeddings: openAiCompatible(
      source.AI_EMBEDDINGS_BASE_URL,
      source.AI_EMBEDDINGS_API_KEY,
      source.AI_EMBEDDINGS_MODEL,
      DEFAULT_EMBEDDINGS_MODEL,
    ),
    captionLanguages: captionLanguages(source.AI_CAPTION_LANGUAGES),
    features: features(source.AI_FEATURES),
    autoRun: source.AI_AUTO_RUN !== "none",
    tuning: tuning(source),
    prices: prices(source),
    limits: limits(source),
  };
}

/**
 * Which pipeline stages can run. A run starts from a transcript, so nothing
 * runs automatically without speech-to-text. Translating an existing
 * caption track (an uploaded one, say) needs only the LLM.
 */
export function aiCapabilities(config: AiConfig): AiCapabilities {
  const transcription = config.stt !== null && featureOn(config, "transcript");
  const llm = config.llm !== null;
  const translation = llm && featureOn(config, "translation");
  return {
    transcription,
    insights: transcription && llm && featureOn(config, "insights"),
    embeddings: transcription && config.embeddings !== null && featureOn(config, "embeddings"),
    translation,
    autoTranslation: transcription && translation && (config.captionLanguages?.length ?? 0) > 0,
    tags: transcription && llm && featureOn(config, "tags"),
    extraction: transcription && llm && featureOn(config, "extraction"),
  };
}

let active: AiConfig = resolveAiConfig(env);

/** The live AI configuration, read once from the environment. */
export function aiConfig(): AiConfig {
  return active;
}

/** Test seam: point the providers at fake servers, or turn AI off. */
export function setAiConfig(next: AiConfig): void {
  active = next;
}
