/**
 * The AI run on a ready video: transcript, chapters, summary and the search index, produced by the
 * fake providers on the stack's network (src/fakes), so every value is known in advance.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { FAKE_TRANSCRIPT } from "../src/fakes/ai-script.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";

const InsightsSchema = z.object({
  status: z.string(),
  transcript: z.object({ language: z.string() }).nullable(),
  summary: z.object({ short: z.string() }).nullable(),
  chapters: z.array(z.object({ start: z.number(), title: z.string() })),
});

let tenant: Tenant;
let videoId = "";

beforeAll(async () => {
  tenant = await newTenant("ai");
  videoId = (await tenant.api.uploadReadyVideo({ title: "AI run" })).id;
});

describe("AI on a ready video", () => {
  it("completes the run with chapters and a summary", async () => {
    const insights = await waitFor("the AI run to complete", 120_000, async () => {
      const current = await parseJson(
        await tenant.api.request("GET", `/api/v1/videos/${videoId}/insights`),
        InsightsSchema,
        "read insights",
      );
      if (current.status === "failed") throw new Error("the AI run failed");
      return current.status === "completed" ? current : null;
    });

    expect(insights.transcript).toEqual({ language: "en" });
    expect(insights.summary?.short).toBe("A short test clip about orange penguins.");
    expect(insights.chapters.map(({ start, title }) => ({ start, title }))).toEqual([
      { start: 0, title: "Welcome" },
      { start: 3, title: "Orange penguins" },
      { start: 6, title: "Goodbye" },
    ]);
  });

  it("serves the timed transcript", async () => {
    const transcript = await parseJson(
      await tenant.api.request("GET", `/api/v1/videos/${videoId}/transcript`),
      z.object({ segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })) }),
      "read the transcript",
    );
    expect(transcript.segments).toEqual(FAKE_TRANSCRIPT.map((segment) => ({ ...segment })));
  });

  it("finds the moment a phrase is spoken through semantic search", async () => {
    const search = await waitFor("the passage to be searchable", 60_000, async () => {
      const result = await parseJson(
        await tenant.api.request("GET", `/api/v1/search?q=${encodeURIComponent("orange penguins")}`),
        z.object({
          mode: z.string(),
          results: z.array(z.object({ videoId: z.string(), startSeconds: z.number(), snippet: z.string().nullable() })),
        }),
        "search",
      );
      return result.results.length > 0 ? result : null;
    });

    expect(search.mode).toBe("semantic");
    // A clip this short is one search passage, so the match starts at the beginning.
    expect(search.results[0]).toEqual(expect.objectContaining({ videoId, startSeconds: 0 }));
    expect(search.results[0]?.snippet).toContain("orange penguins");
  });
});
