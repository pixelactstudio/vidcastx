import { aiCapabilities, resolveAiConfig } from "@server/ai/config";
import { describe, expect, it } from "vitest";

describe("resolveAiConfig", () => {
  it("turns everything off when no keys or base URLs are set", () => {
    const config = resolveAiConfig({});

    expect(config).toEqual({ stt: null, llm: null, embeddings: null });
    expect(aiCapabilities(config)).toEqual({ transcription: false, insights: false, embeddings: false });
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
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-ant",
      model: "claude-sonnet-5-5",
    });
  });

  it("sends Claude requests to ANTHROPIC_BASE_URL when it is set (a gateway or proxy)", () => {
    expect(
      resolveAiConfig({ ANTHROPIC_API_KEY: "sk-ant", ANTHROPIC_BASE_URL: "http://gateway.internal:8080/" }).llm,
    ).toEqual({
      baseUrl: "http://gateway.internal:8080",
      apiKey: "sk-ant",
      model: "claude-sonnet-5-5",
    });
  });

  it("defaults embeddings to text-embedding-3-small", () => {
    expect(resolveAiConfig({ AI_EMBEDDINGS_API_KEY: "sk-emb" }).embeddings?.model).toBe("text-embedding-3-small");
  });
});

describe("aiCapabilities", () => {
  it("needs a transcript before chapters, summary or embeddings can run", () => {
    const config = resolveAiConfig({ ANTHROPIC_API_KEY: "sk-ant", AI_EMBEDDINGS_API_KEY: "sk-emb" });

    expect(aiCapabilities(config)).toEqual({ transcription: false, insights: false, embeddings: false });
  });

  it("runs each stage that is configured", () => {
    const sttOnly = resolveAiConfig({ AI_STT_API_KEY: "sk" });
    const all = resolveAiConfig({ AI_STT_API_KEY: "sk", ANTHROPIC_API_KEY: "sk-ant", AI_EMBEDDINGS_API_KEY: "sk" });

    expect(aiCapabilities(sttOnly)).toEqual({ transcription: true, insights: false, embeddings: false });
    expect(aiCapabilities(all)).toEqual({ transcription: true, insights: true, embeddings: true });
  });
});
