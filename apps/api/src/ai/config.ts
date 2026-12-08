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

/** Which providers are configured. `null` means that provider is off. */
export interface AiConfig {
  stt: OpenAiCompatibleConfig | null;
  llm: AnthropicConfig | null;
  embeddings: OpenAiCompatibleConfig | null;
}

export interface AiCapabilities {
  transcription: boolean;
  insights: boolean;
  embeddings: boolean;
}

/** The AI variables of `env.ts`, all optional. */
export interface AiEnv {
  AI_STT_BASE_URL?: string;
  AI_STT_API_KEY?: string;
  AI_STT_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  AI_LLM_MODEL?: string;
  AI_EMBEDDINGS_BASE_URL?: string;
  AI_EMBEDDINGS_API_KEY?: string;
  AI_EMBEDDINGS_MODEL?: string;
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

/** Turn the AI environment variables into provider configuration. */
export function resolveAiConfig(source: AiEnv): AiConfig {
  return {
    stt: openAiCompatible(source.AI_STT_BASE_URL, source.AI_STT_API_KEY, source.AI_STT_MODEL, DEFAULT_STT_MODEL),
    llm: source.ANTHROPIC_API_KEY
      ? {
          baseUrl: trimSlash(source.ANTHROPIC_BASE_URL ?? ANTHROPIC_BASE_URL),
          apiKey: source.ANTHROPIC_API_KEY,
          model: source.AI_LLM_MODEL ?? DEFAULT_LLM_MODEL,
        }
      : null,
    embeddings: openAiCompatible(
      source.AI_EMBEDDINGS_BASE_URL,
      source.AI_EMBEDDINGS_API_KEY,
      source.AI_EMBEDDINGS_MODEL,
      DEFAULT_EMBEDDINGS_MODEL,
    ),
  };
}

/**
 * Which pipeline stages can run. Everything starts from a transcript, so
 * nothing runs without speech-to-text.
 */
export function aiCapabilities(config: AiConfig): AiCapabilities {
  const transcription = config.stt !== null;
  return {
    transcription,
    insights: transcription && config.llm !== null,
    embeddings: transcription && config.embeddings !== null,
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
