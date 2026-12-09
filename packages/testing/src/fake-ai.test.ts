import { describe, expect, it } from "vitest";

import type { RecordedRequest } from "./fake-ai";
import { fakeEmbedding, fakeTranslation, translationRequestOf } from "./fake-ai";

function chatRequest(messages: { role: string; content: string }[]): RecordedRequest {
  return { path: "/v1/messages", headers: new Headers(), body: { messages } };
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
}

const PROMPT = JSON.stringify({
  source_language: "en",
  source_language_name: "English",
  target_language: "es",
  target_language_name: "Spanish",
  cues: [
    { id: 1, text: "Hello" },
    { id: 2, text: "Goodbye" },
  ],
});

describe("fakeTranslation", () => {
  it("prefixes every cue with the target language and keeps the ids", () => {
    expect(
      fakeTranslation({
        sourceLanguage: "en",
        targetLanguage: "de",
        cues: [
          { id: 4, text: "One" },
          { id: 5, text: "Two" },
        ],
      }),
    ).toEqual({
      cues: [
        { id: 4, text: "[de] One" },
        { id: 5, text: "[de] Two" },
      ],
    });
  });
});

describe("translationRequestOf", () => {
  it("reads the translation the last user message asks for", () => {
    const request = chatRequest([
      { role: "system", content: "Translate." },
      { role: "user", content: PROMPT },
    ]);

    expect(translationRequestOf(request)).toEqual({
      sourceLanguage: "en",
      targetLanguage: "es",
      cues: [
        { id: 1, text: "Hello" },
        { id: 2, text: "Goodbye" },
      ],
    });
  });

  it("is null for a request with no chat messages", () => {
    expect(translationRequestOf({ path: "/v1/embeddings", headers: new Headers(), body: { input: "x" } })).toBeNull();
  });

  it("is null for a request with no user message", () => {
    expect(translationRequestOf(chatRequest([{ role: "system", content: PROMPT }]))).toBeNull();
  });

  it("is null when the user message is not JSON, as in an insights request", () => {
    expect(translationRequestOf(chatRequest([{ role: "user", content: "Summarize this transcript" }]))).toBeNull();
  });

  it("is null when the user message is JSON of another shape", () => {
    expect(translationRequestOf(chatRequest([{ role: "user", content: '{"transcript":"hi"}' }]))).toBeNull();
  });
});

describe("fakeEmbedding", () => {
  it("gives texts that share words a higher similarity", () => {
    const cats = fakeEmbedding("cats purr softly");

    expect(dot(cats, fakeEmbedding("cats purr loudly"))).toBeGreaterThan(dot(cats, fakeEmbedding("rockets launch")));
  });
});
