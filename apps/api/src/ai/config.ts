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
  };
}

/**
 * Which pipeline stages can run. A run starts from a transcript, so nothing
 * runs automatically without speech-to-text. Translating an existing
 * caption track (an uploaded one, say) needs only the LLM.
 */
export function aiCapabilities(config: AiConfig): AiCapabilities {
  const transcription = config.stt !== null;
  const translation = config.llm !== null;
  return {
    transcription,
    insights: transcription && translation,
    embeddings: transcription && config.embeddings !== null,
    translation,
    autoTranslation: transcription && translation && (config.captionLanguages?.length ?? 0) > 0,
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
