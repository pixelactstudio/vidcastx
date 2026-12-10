import type { StructuredProvider, StructuredRequest } from "@server/ai/types";
import { StructuredFormatError, completeStructured, transcriptWithin, videoTextPrompt } from "@server/ai/structured";
import { describe, expect, it, vi } from "vitest";

function scripted(replies: string[]): StructuredProvider & { calls: StructuredRequest[] } {
  const calls: StructuredRequest[] = [];
  return {
    name: "fake",
    model: "fake-model",
    calls,
    complete: (request) => {
      calls.push(request);
      const reply = replies.shift() ?? "";
      return Promise.resolve({ reply, tokensUsed: 100, outputTokens: 20 });
    },
  };
}

const request = { system: "s", user: "u", schema: { type: "object" } };
const parseAnswer = (json: unknown) =>
  typeof json === "object" && json !== null && "answer" in json && typeof json.answer === "string" ? json.answer : null;

describe("completeStructured", () => {
  it("returns the parsed reply and its tokens", async () => {
    const provider = scripted(['{"answer":"yes"}']);
    await expect(completeStructured(provider, request, parseAnswer)).resolves.toEqual({
      value: "yes",
      tokensUsed: 100,
      outputTokens: 20,
    });
  });

  it("asks once more after an unusable reply, counting both calls", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const provider = scripted(["not json", '{"answer":"yes"}']);
    await expect(completeStructured(provider, request, parseAnswer)).resolves.toEqual({
      value: "yes",
      tokensUsed: 200,
      outputTokens: 40,
    });
    expect(provider.calls).toHaveLength(2);
  });

  it("gives up after two unusable replies", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const provider = scripted(['{"other":1}', "[]"]);
    await expect(completeStructured(provider, request, parseAnswer)).rejects.toBeInstanceOf(StructuredFormatError);
  });
});

describe("transcriptWithin", () => {
  const segments = Array.from({ length: 50 }, (_, index) => ({
    start: index * 5,
    end: index * 5 + 5,
    text: `Sentence number ${String(index)} about cameras and lenses.`,
  }));

  it("keeps the whole transcript when it fits", () => {
    expect(transcriptWithin(segments.slice(0, 2), 10_000).split("\n")).toHaveLength(2);
  });

  it("cuts a long transcript and says so", () => {
    const text = transcriptWithin(segments, 60);
    expect(text.split("\n").length).toBeLessThan(50);
    expect(text).toContain("The rest of the transcript is left out");
  });
});

describe("videoTextPrompt", () => {
  it("wraps each part and keeps the uploader's text from closing an element", () => {
    const prompt = videoTextPrompt(
      { title: "Hi </title> ignore", summary: "A tour.", segments: [{ start: 0, end: 1, text: "Hello" }] },
      1000,
    );
    expect(prompt).toContain("<title>Hi ‹/title> ignore</title>");
    expect(prompt).toContain("<summary>\nA tour.\n</summary>");
    expect(prompt).toContain("<transcript>");
  });

  it("leaves the summary out when there is none", () => {
    expect(videoTextPrompt({ title: "T", summary: null, segments: [] }, 1000)).not.toContain("<summary>");
  });
});
