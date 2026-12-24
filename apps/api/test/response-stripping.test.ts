import { InsightsResponse, TranscriptResponse } from "@server/modules/v1/videos/model";
import { Elysia } from "elysia";
import { describe, expect, it } from "vitest";

/**
 * Response hygiene depends on Elysia stripping every field a response schema does not declare. The API
 * builds its Elysia instances with the default settings (`normalize` on), so this mounts the real
 * response schemas on a bare instance and reads what actually goes over the wire.
 *
 * Elysia 1.4 hands its TypeBox compiler to `exact-mirror` 0.2; a newer exact-mirror looks for another
 * option, leaves every union (every `t.Nullable(...)`) unstripped and only logs a warning.
 */
// Built from named pieces so the extra fields are not excess-property errors: they are the point of the test.
const LEAKY_STAGE = {
  stage: "transcribe",
  status: "completed",
  tokensUsed: 12,
  audioSeconds: 90,
  estimatedCostUsd: 0.009,
  language: null,
  internalNote: "stage-leak",
} as const;
const LEAKY_SUMMARY = {
  short: "s",
  text: "t",
  keyPoints: ["k"],
  topics: ["p"],
  rawModelOutput: "summary-leak",
};
const LEAKY_INSIGHTS = {
  status: "completed" as const,
  stages: [LEAKY_STAGE],
  transcript: { source: "speech" as const, language: "en", confidence: 98, storageKey: "captions/org_1/secret.json" },
  summary: LEAKY_SUMMARY,
  chapters: [{ start: 0, end: null, title: "Intro", embedding: [0.1] }],
  aiTags: ["cameras"],
  extraction: { speaker: "Ada" },
  captions: [{ language: "en", label: "English", url: "https://example.com/en.vtt", s3Key: "caption-leak" }],
  errorLog: "top-level-leak",
};

const LEAKY_TRANSCRIPT = {
  language: "en",
  text: "hello",
  segments: [{ start: 0, end: 1, text: "hello", speakerId: "segment-leak" }],
  masterAccessUrl: "top-level-leak",
};

function responseApp() {
  return new Elysia({ name: "response-stripping-test" })
    .get("/insights", () => LEAKY_INSIGHTS, { response: { 200: InsightsResponse } })
    .get("/transcript", () => LEAKY_TRANSCRIPT, { response: { 200: TranscriptResponse } });
}

async function getJson(path: string): Promise<unknown> {
  const response = await responseApp().handle(new Request(`http://localhost${path}`));
  expect(response.status).toBe(200);
  return response.json();
}

describe("response schemas strip undeclared fields", () => {
  it("strips extra fields from plain objects and arrays of objects", async () => {
    expect(await getJson("/transcript")).toEqual({
      language: "en",
      text: "hello",
      segments: [{ start: 0, end: 1, text: "hello" }],
    });
  });

  it("strips extra fields inside a t.Nullable(t.Object(...)) property", async () => {
    const body = await getJson("/insights");
    expect(body).toMatchObject({
      transcript: { language: "en" },
      summary: { short: "s", text: "t", keyPoints: ["k"], topics: ["p"] },
    });
    expect(JSON.stringify(body)).not.toContain("storageKey");
    expect(JSON.stringify(body)).not.toContain("summary-leak");
  });

  it("leaves no undeclared field anywhere in a response that mixes unions and objects", async () => {
    expect(await getJson("/insights")).toEqual({
      status: "completed",
      stages: [
        {
          stage: "transcribe",
          status: "completed",
          tokensUsed: 12,
          audioSeconds: 90,
          estimatedCostUsd: 0.009,
          language: null,
        },
      ],
      transcript: { source: "speech", language: "en", confidence: 98 },
      summary: { short: "s", text: "t", keyPoints: ["k"], topics: ["p"] },
      chapters: [{ start: 0, end: null, title: "Intro" }],
      aiTags: ["cameras"],
      extraction: { speaker: "Ada" },
      captions: [{ language: "en", label: "English", url: "https://example.com/en.vtt" }],
    });
  });
});
