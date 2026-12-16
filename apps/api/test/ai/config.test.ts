import { AiConfigError, aiCapabilities, aiPrices, aiServerLimits, aiTuning, resolveAiConfig } from "@server/ai/config";
import { describe, expect, it } from "vitest";

describe("resolveAiConfig", () => {
  it("turns everything off when no keys or base URLs are set", () => {
    const config = resolveAiConfig({});

    expect(config).toEqual({
      stt: null,
      llm: null,
      embeddings: null,
      captionLanguages: [],
      features: ["transcript", "insights", "embeddings", "translation", "tags", "extraction"],
      autoRun: true,
      tuning: {},
      prices: {},
      limits: {},
    });
    expect(aiCapabilities(config)).toEqual({
      transcription: false,
      insights: false,
      embeddings: false,
      translation: false,
      autoTranslation: false,
      tags: false,
      extraction: false,
    });
  });

  it("uses OpenAI defaults for a speech-to-text key alone", () => {
    expect(resolveAiConfig({ AI_STT_API_KEY: "sk-stt" }).stt).toEqual({
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk-stt",
      model: "whisper-1",
    });
  });

  it("accepts a keyless OpenAI-compatible base URL for local models, without a trailing slash", () => {
    const config = resolveAiConfig({
      AI_STT_BASE_URL: "http://localhost:8000/v1/",
      AI_STT_MODEL: "large-v3",
      AI_EMBEDDINGS_BASE_URL: "http://localhost:11434/v1",
      AI_EMBEDDINGS_MODEL: "nomic-embed-text",
    });

    expect(config.stt).toEqual({ baseUrl: "http://localhost:8000/v1", apiKey: null, model: "large-v3" });
    expect(config.embeddings).toEqual({
      baseUrl: "http://localhost:11434/v1",
      apiKey: null,
      model: "nomic-embed-text",
    });
  });

  it("enables Claude with the default model when only the Anthropic key is set", () => {
    expect(resolveAiConfig({ ANTHROPIC_API_KEY: "sk-ant" }).llm).toEqual({
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-ant",
      model: "claude-sonnet-5-5",
    });
  });

  it("sends Claude requests to ANTHROPIC_BASE_URL when it is set (a gateway or proxy)", () => {
    expect(
      resolveAiConfig({ ANTHROPIC_API_KEY: "sk-ant", ANTHROPIC_BASE_URL: "http://gateway.internal:8080/" }).llm,
    ).toEqual({
      provider: "anthropic",
      baseUrl: "http://gateway.internal:8080",
      apiKey: "sk-ant",
      model: "claude-sonnet-5-5",
    });
  });

  it("defaults embeddings to text-embedding-3-small", () => {
    expect(resolveAiConfig({ AI_EMBEDDINGS_API_KEY: "sk-emb" }).embeddings?.model).toBe("text-embedding-3-small");
  });
});

describe("resolveAiConfig: LLM provider selection", () => {
  it("uses an OpenAI-compatible server for a base URL alone, with no key for a local server", () => {
    expect(resolveAiConfig({ AI_LLM_BASE_URL: "http://localhost:11434/v1/", AI_LLM_MODEL: "qwen3:8b" }).llm).toEqual({
      provider: "openai-compatible",
      baseUrl: "http://localhost:11434/v1",
      apiKey: null,
      model: "qwen3:8b",
    });
  });

  it("prefers the OpenAI-compatible base URL over an Anthropic key when no provider is named", () => {
    const llm = resolveAiConfig({
      ANTHROPIC_API_KEY: "sk-ant",
      AI_LLM_BASE_URL: "http://vllm:8000/v1",
      AI_LLM_API_KEY: "token",
      AI_LLM_MODEL: "Qwen/Qwen3-8B",
    }).llm;

    expect(llm).toEqual({
      provider: "openai-compatible",
      baseUrl: "http://vllm:8000/v1",
      apiKey: "token",
      model: "Qwen/Qwen3-8B",
    });
  });

  it("uses OpenAI's API for an LLM key alone", () => {
    expect(resolveAiConfig({ AI_LLM_API_KEY: "sk-llm", AI_LLM_MODEL: "gpt-5-mini" }).llm).toEqual({
      provider: "openai-compatible",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk-llm",
      model: "gpt-5-mini",
    });
  });

  it("follows an explicit provider over the inferred one, with Claude's own base URL", () => {
    const llm = resolveAiConfig({
      AI_LLM_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "sk-ant",
      ANTHROPIC_BASE_URL: "https://llm-proxy.example.com",
      AI_LLM_BASE_URL: "http://ollama:11434/v1",
    }).llm;

    expect(llm).toEqual({
      provider: "anthropic",
      baseUrl: "https://llm-proxy.example.com",
      apiKey: "sk-ant",
      model: "claude-sonnet-5-5",
    });
  });

  it("never treats ANTHROPIC_BASE_URL as an OpenAI-compatible server", () => {
    expect(resolveAiConfig({ ANTHROPIC_BASE_URL: "http://gateway.internal:8080" }).llm).toBeNull();
    expect(
      resolveAiConfig({ ANTHROPIC_API_KEY: "sk-ant", ANTHROPIC_BASE_URL: "http://gateway.internal:8080" }).llm
        ?.provider,
    ).toBe("anthropic");
  });

  it("enables an explicit OpenAI-compatible provider from its settings even with an Anthropic key", () => {
    const llm = resolveAiConfig({
      AI_LLM_PROVIDER: "openai-compatible",
      ANTHROPIC_API_KEY: "sk-ant",
      AI_LLM_API_KEY: "sk-llm",
      AI_LLM_MODEL: "gpt-5-mini",
    }).llm;

    expect(llm?.provider).toBe("openai-compatible");
    expect(llm?.baseUrl).toBe("https://api.openai.com/v1");
  });

  it("fails at startup when a named provider is missing what it needs", () => {
    expect(() => resolveAiConfig({ AI_LLM_PROVIDER: "anthropic" })).toThrow(AiConfigError);
    expect(() => resolveAiConfig({ AI_LLM_PROVIDER: "openai-compatible", AI_LLM_MODEL: "m" })).toThrow(
      /AI_LLM_BASE_URL or AI_LLM_API_KEY/,
    );
  });

  it("requires a model name for an OpenAI-compatible server, since there is no sensible default", () => {
    expect(() => resolveAiConfig({ AI_LLM_BASE_URL: "http://localhost:11434/v1" })).toThrow(/AI_LLM_MODEL/);
  });
});

describe("aiCapabilities", () => {
  it("needs a transcript before chapters, summary, embeddings or automatic translation can run", () => {
    const config = resolveAiConfig({
      ANTHROPIC_API_KEY: "sk-ant",
      AI_EMBEDDINGS_API_KEY: "sk-emb",
      AI_CAPTION_LANGUAGES: "es",
    });

    // Translating a track on request needs only the LLM.
    expect(aiCapabilities(config)).toEqual({
      transcription: false,
      insights: false,
      embeddings: false,
      translation: true,
      autoTranslation: false,
      tags: false,
      extraction: false,
    });
  });

  it("runs each stage that is configured", () => {
    const sttOnly = resolveAiConfig({ AI_STT_API_KEY: "sk" });
    const all = resolveAiConfig({ AI_STT_API_KEY: "sk", ANTHROPIC_API_KEY: "sk-ant", AI_EMBEDDINGS_API_KEY: "sk" });

    expect(aiCapabilities(sttOnly)).toEqual({
      transcription: true,
      insights: false,
      embeddings: false,
      translation: false,
      autoTranslation: false,
      tags: false,
      extraction: false,
    });
    expect(aiCapabilities(all)).toEqual({
      transcription: true,
      insights: true,
      embeddings: true,
      translation: true,
      autoTranslation: false,
      tags: true,
      extraction: true,
    });
    expect(aiCapabilities({ ...all, captionLanguages: ["es", "fr"] }).autoTranslation).toBe(true);
  });

  it("runs chapters and summary with a local OpenAI-compatible model", () => {
    const config = resolveAiConfig({
      AI_STT_BASE_URL: "http://whisper:8000/v1",
      AI_LLM_BASE_URL: "http://ollama:11434/v1",
      AI_LLM_MODEL: "qwen3:8b",
    });

    expect(aiCapabilities(config).insights).toBe(true);
  });
});

describe("resolveAiConfig: AI_CAPTION_LANGUAGES", () => {
  it("reads distinct language tags, in order", () => {
    expect(resolveAiConfig({ AI_CAPTION_LANGUAGES: " es, fr ,pt-BR,es," }).captionLanguages).toEqual([
      "es",
      "fr",
      "pt-BR",
    ]);
    expect(resolveAiConfig({}).captionLanguages).toEqual([]);
  });

  it("refuses something that is not a language tag", () => {
    expect(() => resolveAiConfig({ AI_CAPTION_LANGUAGES: "es,Spanish" })).toThrow(AiConfigError);
    expect(() => resolveAiConfig({ AI_CAPTION_LANGUAGES: "es,Spanish" })).toThrow(/"Spanish"/);
  });
});

describe("resolveAiConfig: features, auto-run and tuning (CFGM-06, CFGM-07)", () => {
  const providers = { AI_STT_API_KEY: "sk", ANTHROPIC_API_KEY: "sk-ant", AI_EMBEDDINGS_API_KEY: "sk-emb" };

  it("turns off the stages AI_FEATURES leaves out", () => {
    const config = resolveAiConfig({
      ...providers,
      AI_FEATURES: "transcript, translation",
      AI_CAPTION_LANGUAGES: "es",
    });
    expect(config.features).toEqual(["transcript", "translation"]);
    expect(aiCapabilities(config)).toEqual({
      transcription: true,
      insights: false,
      embeddings: false,
      translation: true,
      autoTranslation: true,
      tags: false,
      extraction: false,
    });
  });

  it("rejects an unknown feature", () => {
    expect(() => resolveAiConfig({ AI_FEATURES: "transcript,dubbing" })).toThrow(AiConfigError);
  });

  it("runs only on request with AI_AUTO_RUN=none", () => {
    expect(resolveAiConfig({ AI_AUTO_RUN: "none" }).autoRun).toBe(false);
    expect(resolveAiConfig({}).autoRun).toBe(true);
  });

  it("keeps the tuning variables that are set, in milliseconds where they are timeouts", () => {
    const config = resolveAiConfig({
      AI_STT_TIMEOUT_SECONDS: 1800,
      AI_LLM_MAX_TOKENS: 4000,
      AI_TRANSLATION_BATCH_SIZE: 20,
    });
    expect(config.tuning).toEqual({ sttTimeoutMs: 1_800_000, llmMaxTokens: 4000, translationBatchSize: 20 });
    expect(aiTuning(config)).toMatchObject({ sttTimeoutMs: 1_800_000, llmTimeoutMs: 600_000, sttChunkSeconds: 600 });
  });
});

describe("resolveAiConfig: unit prices and monthly limits (AI-18)", () => {
  it("reads the prices that are set and leaves the others out", () => {
    const config = resolveAiConfig({ AI_PRICE_STT_PER_MINUTE: 0.006, AI_PRICE_LLM_INPUT_PER_MILLION_TOKENS: 3 });
    expect(config.prices).toEqual({ sttPerMinute: 0.006, llmInputPerMillionTokens: 3 });
    expect(aiPrices(config)).toEqual({
      sttPerMinute: 0.006,
      llmInputPerMillionTokens: 3,
      llmOutputPerMillionTokens: null,
      embeddingsPerMillionTokens: null,
    });
  });

  it("keeps the cost limit in cents", () => {
    const config = resolveAiConfig({ AI_MONTHLY_MINUTES_LIMIT: 600, AI_MONTHLY_COST_LIMIT_USD: 12.5 });
    expect(aiServerLimits(config)).toEqual({ monthlyMinutes: 600, monthlyCostCents: 1250 });
    expect(aiServerLimits(resolveAiConfig({}))).toEqual({ monthlyMinutes: null, monthlyCostCents: null });
  });

  it("turns tags and extraction off with AI_FEATURES", () => {
    const config = resolveAiConfig({
      AI_STT_API_KEY: "sk",
      ANTHROPIC_API_KEY: "sk-ant",
      AI_FEATURES: "transcript,insights,tags",
    });
    expect(aiCapabilities(config)).toMatchObject({ tags: true, extraction: false });
  });
});
