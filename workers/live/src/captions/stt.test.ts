import type { FetchServer } from "@vidcastx/testing/http-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startFetchServer } from "@vidcastx/testing/http-server";

import { createTranscriber, resolveSttConfig, responseFormatFor, SttError } from "./stt";

describe("resolveSttConfig", () => {
  it("is off without a key or a base URL", () => {
    expect(resolveSttConfig({})).toBeNull();
    expect(resolveSttConfig({ AI_STT_MODEL: "whisper-1" })).toBeNull();
  });

  it("defaults to OpenAI and whisper-1, and takes a keyless local server", () => {
    expect(resolveSttConfig({ AI_STT_API_KEY: "sk" })).toEqual({
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk",
      model: "whisper-1",
    });
    expect(resolveSttConfig({ AI_STT_BASE_URL: "http://speaches:8000/v1/", AI_STT_MODEL: "small" })).toEqual({
      baseUrl: "http://speaches:8000/v1",
      apiKey: null,
      model: "small",
    });
  });
});

describe("responseFormatFor", () => {
  it("asks Whisper models for segments and gpt-4o models for plain JSON", () => {
    expect(responseFormatFor("whisper-1")).toBe("verbose_json");
    expect(responseFormatFor("whisper-large-v3-turbo")).toBe("verbose_json");
    expect(responseFormatFor("gpt-4o-mini-transcribe")).toBe("json");
  });
});

/** What the fake provider answers next; each test sets it. */
let reply = (): Response => Response.json({ text: "" });

describe("createTranscriber", () => {
  let server: FetchServer;
  const forms: { auth: string | null; fields: Record<string, string> }[] = [];

  beforeAll(async () => {
    server = await startFetchServer(async (request) => {
      // oxlint-disable-next-line typescript/no-deprecated -- test server: it reads the multipart upload the client sends
      const form = await request.formData();
      const fields: Record<string, string> = {};
      for (const [key, value] of form.entries()) fields[key] = typeof value === "string" ? value : value.type;
      forms.push({ auth: request.headers.get("authorization"), fields });
      return reply();
    });
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    forms.length = 0;
  });

  const request = { audio: Buffer.from("RIFF"), language: "de", previousText: "", duration: 6 };

  it("sends WAV with the language and the previous text, and reads the segments", async () => {
    reply = () =>
      Response.json({
        text: " Guten Tag. Willkommen ",
        segments: [
          { start: 0, end: 1.5, text: " Guten Tag. " },
          { start: 1.5, end: 3, text: " " },
          { start: 3, end: 5, text: "Willkommen" },
        ],
      });
    const transcribe = createTranscriber({ baseUrl: `${server.url}/v1`, apiKey: "sk-test", model: "whisper-1" });
    const result = await transcribe({ ...request, previousText: `${"x".repeat(300)} end of last chunk` });

    expect(result).toEqual({
      text: "Guten Tag. Willkommen",
      cues: [
        { start: 0, end: 1.5, text: "Guten Tag." },
        { start: 3, end: 5, text: "Willkommen" },
      ],
    });
    expect(forms[0]?.auth).toBe("Bearer sk-test");
    expect(forms[0]?.fields).toMatchObject({
      file: "audio/wav",
      model: "whisper-1",
      language: "de",
      response_format: "verbose_json",
      "timestamp_granularities[]": "segment",
    });
    expect(forms[0]?.fields.prompt).toHaveLength(200);
    expect(forms[0]?.fields.prompt?.endsWith("end of last chunk")).toBe(true);
  });

  it("makes one cue of the whole chunk when the model gives no timings", async () => {
    reply = () => Response.json({ text: "Hello there" });
    const transcribe = createTranscriber({ baseUrl: server.url, apiKey: null, model: "gpt-4o-mini-transcribe" });
    expect(await transcribe(request)).toEqual({
      text: "Hello there",
      cues: [{ start: 0, end: 6, text: "Hello there" }],
    });
    expect(forms[0]?.auth).toBeNull();
    expect(forms[0]?.fields).toMatchObject({ response_format: "json" });
    expect(forms[0]?.fields).not.toHaveProperty("prompt");
    expect(forms[0]?.fields).not.toHaveProperty("timestamp_granularities[]");
  });

  it("fails with the provider's status and message", async () => {
    reply = () => new Response("quota exceeded", { status: 429 });
    const transcribe = createTranscriber({ baseUrl: server.url, apiKey: "sk", model: "whisper-1" });
    const error: unknown = await transcribe(request).catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(SttError);
    expect(error).toMatchObject({ status: 429, message: "Speech-to-text answered 429: quota exceeded" });
  });

  it("fails on an answer it cannot read", async () => {
    reply = () => Response.json({ transcript: "?" });
    const transcribe = createTranscriber({ baseUrl: server.url, apiKey: "sk", model: "whisper-1" });
    await expect(transcribe(request)).rejects.toThrow(/Unexpected transcription/);
  });
});
