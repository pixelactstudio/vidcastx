import { InsightsFormatError } from "@server/ai/insights";
import { createClaudeInsights, InsightsRefusedError } from "@server/ai/providers/anthropic";
import { AiProviderError } from "@server/ai/providers/errors";
import {
  createOpenAiEmbeddings,
  createOpenAiInsights,
  createOpenAiTranscription,
} from "@server/ai/providers/openai-compatible";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { FakeAiProviders } from "@vidcastx/testing/fake-ai";

const fake = new FakeAiProviders();
beforeAll(async () => {
  await fake.start();
});
afterAll(async () => {
  await fake.stop();
});
beforeEach(() => {
  fake.reset();
});

/** The error a promise rejects with (or its value, which then fails the `toBeInstanceOf`). */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    (value) => value,
    (error: unknown) => error,
  );
}

function stt() {
  const config = fake.config().stt;
  if (!config) throw new Error("stt config missing");
  return createOpenAiTranscription(config);
}

function embeddings(model = "text-embedding-3-small") {
  const config = fake.config().embeddings;
  if (!config) throw new Error("embeddings config missing");
  return createOpenAiEmbeddings({ ...config, model });
}

function claude() {
  const config = fake.config().llm;
  if (!config) throw new Error("llm config missing");
  return createClaudeInsights(config);
}

function local() {
  const config = fake.config({ llm: "openai-compatible" }).llm;
  if (config?.provider !== "openai-compatible") throw new Error("openai-compatible llm config missing");
  return createOpenAiInsights(config);
}

function lastMessage(body: Record<string, unknown>): string {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  return JSON.stringify(messages.at(-1));
}

describe("OpenAI-compatible transcription", () => {
  it("uploads the audio for timestamped segments and returns them", async () => {
    fake.segments = [
      { start: 0, end: 2.5, text: " Hello" },
      { start: 2.5, end: 4, text: " world" },
    ];

    const result = await stt().transcribe(new Uint8Array([1, 2, 3]), "audio.mp3");

    expect(result).toEqual({
      language: "en",
      text: "Hello world",
      confidence: null,
      durationSeconds: 4,
      segments: [
        { start: 0, end: 2.5, text: "Hello" },
        { start: 2.5, end: 4, text: "world" },
      ],
    });
    const [request] = fake.requestsTo("/v1/audio/transcriptions");
    expect(request?.headers.get("authorization")).toBe("Bearer sk-stt");
    expect(request?.body).toMatchObject({
      model: "whisper-1",
      response_format: "verbose_json",
      "timestamp_granularities[]": "segment",
      file: { name: "audio.mp3", size: 3 },
    });
  });

  it("keeps ISO codes and marks unknown languages as undetermined", async () => {
    fake.language = "de";
    expect((await stt().transcribe(new Uint8Array([1]), "a.mp3")).language).toBe("de");

    fake.language = "klingon";
    expect((await stt().transcribe(new Uint8Array([1]), "a.mp3")).language).toBe("und");
  });

  it("sends no authorization header to a keyless local server", async () => {
    const config = fake.config().stt;
    if (!config) throw new Error("stt config missing");
    await createOpenAiTranscription({ ...config, apiKey: null }).transcribe(new Uint8Array([1]), "a.mp3");

    expect(fake.requestsTo("/v1/audio/transcriptions")[0]?.headers.get("authorization")).toBeNull();
  });

  it("raises a provider error on a failed request", async () => {
    fake.overrides.transcriptions = () => Response.json({ error: { message: "bad key" } }, { status: 401 });

    const error = await rejectionOf(stt().transcribe(new Uint8Array([1]), "a.mp3"));

    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ status: 401 });
  });
});

describe("transcription quality (AI-30, AI-31)", () => {
  it("drops segments Whisper marks as no speech", async () => {
    fake.overrides.transcriptions = () =>
      Response.json({
        language: "english",
        duration: 4,
        text: "Hello. Thanks for watching!",
        segments: [
          { start: 0, end: 2, text: " Hello.", no_speech_prob: 0.01, avg_logprob: -0.2 },
          { start: 2, end: 4, text: " Thanks for watching!", no_speech_prob: 0.9, avg_logprob: -1.6 },
        ],
      });

    const result = await stt().transcribe(new Uint8Array([1]), "audio.mp3");

    expect(result.segments).toEqual([{ start: 0, end: 2, text: "Hello." }]);
    expect(result.text).toBe("Hello.");
  });

  it("asks gpt-4o-transcribe models for plain JSON and spreads the text over the duration", async () => {
    const config = fake.config().stt;
    if (!config) throw new Error("stt config missing");
    fake.overrides.transcriptions = () => Response.json({ text: "First line. Second line." });
    const provider = createOpenAiTranscription({ ...config, model: "gpt-4o-transcribe" });

    const result = await provider.transcribe(new Uint8Array([1]), "audio.mp3", { durationSeconds: 10 });

    const [request] = fake.requestsTo("/v1/audio/transcriptions");
    expect(request?.body).toMatchObject({ model: "gpt-4o-transcribe", response_format: "json" });
    expect(request?.body).not.toHaveProperty("timestamp_granularities[]");
    expect(result.segments.length).toBeGreaterThan(0);
    expect(result.segments[0]?.start).toBe(0);
    expect(result.segments.at(-1)?.end).toBeCloseTo(10, 3);
  });
});

describe("OpenAI-compatible embeddings", () => {
  it("embeds in batches and keeps input order", async () => {
    const inputs = Array.from({ length: 70 }, (_, i) => `text ${String(i)}`);

    const { vectors, tokensUsed } = await embeddings().embed(inputs);

    expect(vectors).toHaveLength(70);
    expect(vectors.every((v) => v.length === 1536)).toBe(true);
    const batches = fake.requestsTo("/v1/embeddings");
    expect(batches.map((b) => (Array.isArray(b.body.input) ? b.body.input.length : 0))).toEqual([64, 6]);
    expect(batches[0]?.body).toMatchObject({ model: "text-embedding-3-small", dimensions: 1536 });
    expect(tokensUsed).toBe(700);
  });

  it("does not send `dimensions` to models that may not accept it", async () => {
    await embeddings("nomic-embed-text").embed(["hi"]);

    expect(fake.requestsTo("/v1/embeddings")[0]?.body).not.toHaveProperty("dimensions");
  });

  // DATA-29: local models with fewer dimensions fit the column, zero-padded.
  it("pads shorter vectors to the 1536-dimension column", async () => {
    fake.overrides.embeddings = () =>
      Response.json({ data: [{ index: 0, embedding: [0.6, 0.8] }], usage: { total_tokens: 1 } });

    const { vectors } = await embeddings("nomic-embed-text").embed(["hi"]);
    expect(vectors[0]).toHaveLength(1536);
    expect(vectors[0]?.slice(0, 3)).toEqual([0.6, 0.8, 0]);
  });

  it("rejects vectors wider than the column", async () => {
    fake.overrides.embeddings = () =>
      Response.json({
        data: [{ index: 0, embedding: Array.from({ length: 3072 }, () => 0.1) }],
        usage: { total_tokens: 1 },
      });

    expect(await rejectionOf(embeddings().embed(["hi"]))).toBeInstanceOf(AiProviderError);
  });
});

describe("Claude insights", () => {
  const input = {
    title: "Studio tour",
    durationSeconds: 120,
    segments: [
      { start: 0, end: 30, text: "Welcome to the studio." },
      { start: 60, end: 90, text: "Now lighting." },
    ],
  };

  it("asks for structured JSON and returns clamped insights with token usage", async () => {
    fake.insightsReply = {
      short_summary: "A tour.",
      summary: "The host shows the studio.",
      key_points: ["Light"],
      topics: ["studio"],
      chapters: [
        { start_seconds: 0, title: "Welcome" },
        { start_seconds: 61, title: "Lighting" },
        { start_seconds: 999, title: "Beyond the end" },
      ],
    };

    const { insights, tokensUsed } = await claude().generate(input);

    expect(insights.chapters).toEqual([
      { start: 0, title: "Welcome" },
      { start: 61, title: "Lighting" },
    ]);
    expect(insights.shortSummary).toBe("A tour.");
    expect(tokensUsed).toBe(1500);

    const [request] = fake.requestsTo("/v1/messages");
    expect(request?.headers.get("x-api-key")).toBe("sk-ant");
    expect(request?.headers.get("anthropic-version")).toBe("2026-10-21");
    expect(request?.body).toMatchObject({
      model: "claude-sonnet-5-5",
      output_config: { format: { type: "json_schema" } },
    });
    expect(JSON.stringify(request?.body.messages)).toContain("[01:00] Now lighting.");
  });

  it("opts into server-side refusal fallbacks for models that support them", async () => {
    fake.insightsReply = { short_summary: "", summary: "", key_points: [], topics: [], chapters: [] };
    await claude().generate(input);

    const [request] = fake.requestsTo("/v1/messages");
    expect(request?.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
    expect(request?.body.fallbacks).toBe("default");
  });

  it("leaves fallbacks off for other models", async () => {
    const config = fake.config().llm;
    if (!config) throw new Error("llm config missing");
    fake.insightsReply = { short_summary: "", summary: "", key_points: [], topics: [], chapters: [] };

    await createClaudeInsights({ ...config, model: "claude-haiku-5-5" }).generate(input);

    const [request] = fake.requestsTo("/v1/messages");
    expect(request?.headers.get("anthropic-beta")).toBeNull();
    expect(request?.body).not.toHaveProperty("fallbacks");
  });

  it("reports a refusal instead of parsing it", async () => {
    fake.overrides.messages = () =>
      Response.json({
        content: [],
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: null, explanation: "no" },
        usage: { input_tokens: 10, output_tokens: 0 },
      });

    expect(await rejectionOf(claude().generate(input))).toBeInstanceOf(InsightsRefusedError);
  });

  it("raises a provider error on an API error", async () => {
    fake.overrides.messages = () =>
      Response.json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, { status: 529 });

    expect(await rejectionOf(claude().generate(input))).toBeInstanceOf(AiProviderError);
  });
});

describe("OpenAI-compatible insights", () => {
  const input = {
    title: "Studio tour",
    durationSeconds: 120,
    segments: [
      { start: 0, end: 30, text: "Welcome to the studio." },
      { start: 60, end: 90, text: "Now lighting." },
    ],
  };
  const validReply = {
    short_summary: "A tour.",
    summary: "The host shows the studio.",
    key_points: ["Light"],
    topics: ["studio"],
    chapters: [
      { start_seconds: 0, title: "Welcome" },
      { start_seconds: 61, title: "Lighting" },
    ],
  };

  it("asks for a JSON object that follows the schema and returns valid insights", async () => {
    fake.chatReplies = [JSON.stringify(validReply)];

    const provider = local();
    const { insights, tokensUsed } = await provider.generate(input);

    expect(provider).toMatchObject({ name: "openai-compatible", model: "llama3.1" });
    expect(insights).toEqual({
      shortSummary: "A tour.",
      summary: "The host shows the studio.",
      keyPoints: ["Light"],
      topics: ["studio"],
      chapters: [
        { start: 0, title: "Welcome" },
        { start: 61, title: "Lighting" },
      ],
    });
    expect(tokensUsed).toBe(1200);

    const requests = fake.requestsTo("/v1/chat/completions");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer sk-llm");
    expect(requests[0]?.body).toMatchObject({ model: "llama3.1", response_format: { type: "json_object" } });
    const prompt = JSON.stringify(requests[0]?.body.messages);
    expect(prompt).toContain("short_summary");
    expect(prompt).toContain("start_seconds");
    expect(prompt).toContain("[01:00] Now lighting.");
  });

  it("retries once with a repair prompt that names the problem, then uses the valid reply", async () => {
    fake.chatReplies = ['{"short_summary": "A tour."}', JSON.stringify(validReply)];

    const { insights, tokensUsed } = await local().generate(input);

    expect(insights.shortSummary).toBe("A tour.");
    expect(tokensUsed).toBe(2400);
    const requests = fake.requestsTo("/v1/chat/completions");
    expect(requests).toHaveLength(2);
    const repair = requests[1]?.body ?? {};
    expect(repair).toMatchObject({ response_format: { type: "json_object" } });
    expect(repair.messages).toContainEqual({ role: "assistant", content: '{"short_summary": "A tour."}' });
    expect(lastMessage(repair)).toContain("summary");
    expect(lastMessage(repair)).toMatch(/wrong shape/);
  });

  it("fails with a clear error when the reply is invalid twice", async () => {
    fake.chatReplies = ["Sure! Here are the chapters.", "Still not JSON"];

    const error = await rejectionOf(local().generate(input));

    if (!(error instanceof InsightsFormatError)) throw new TypeError("expected an InsightsFormatError");
    expect(error.message).toMatch(/llama3\.1.*invalid.*twice.*not JSON/s);
    expect(fake.requestsTo("/v1/chat/completions")).toHaveLength(2);
  });

  it("sends no authorization header to a keyless local server", async () => {
    const config = fake.config({ llm: "openai-compatible" }).llm;
    if (config?.provider !== "openai-compatible") throw new Error("openai-compatible llm config missing");
    fake.chatReplies = [JSON.stringify(validReply)];

    await createOpenAiInsights({ ...config, apiKey: null }).generate(input);

    expect(fake.requestsTo("/v1/chat/completions")[0]?.headers.get("authorization")).toBeNull();
  });

  it("raises a provider error on a failed request, without a retry", async () => {
    fake.overrides.chatCompletions = () => Response.json({ error: { message: "model not found" } }, { status: 404 });

    const error = await rejectionOf(local().generate(input));

    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ status: 404 });
    expect(fake.requestsTo("/v1/chat/completions")).toHaveLength(1);
  });
});
