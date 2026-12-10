import { app } from "@server/app";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { transcripts } from "@vidcastx/database/schema/transcript-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createOrganization } from "./helpers/auth";

useTestApp();

const API = "http://localhost:4001/api/v1/playback";

const SEGMENTS = [
  { start: 0, end: 4, text: "Welcome to the tour." },
  { start: 4, end: 9, text: "Here are the penguins." },
];

async function seed(options: { private?: boolean; transcript?: "completed" | "processing" | null } = {}) {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, {
    status: "ready",
    visibility: options.private ? "private" : "public",
    playbackPolicy: options.private ? "signed" : "public",
  });
  const state = options.transcript === undefined ? "completed" : options.transcript;
  if (state) {
    await db.insert(transcripts).values({
      videoId: video.id,
      language: "en",
      status: state,
      content: SEGMENTS.map((segment) => segment.text).join(" "),
      segments: SEGMENTS,
    });
  }
  return video.playbackId;
}

function get(url: string): Promise<Response> {
  return app.handle(new Request(url, { headers: { origin: "https://viewer.example" } }));
}

describe("GET /v1/playback/:playbackId/transcript (WEB-16)", () => {
  it("serves the transcript of a public video to anyone", async () => {
    const playbackId = await seed();

    const res = await get(`${API}/${playbackId}/transcript`);

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({
      language: "en",
      text: "Welcome to the tour. Here are the penguins.",
      segments: SEGMENTS,
    });
  });

  it("needs a token for a signed video", async () => {
    const playbackId = await seed({ private: true });
    const { token } = await signPlaybackToken(playbackId, 600);

    expect((await get(`${API}/${playbackId}/transcript`)).status).toBe(401);
    const res = await get(`${API}/${playbackId}/transcript?token=${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("404s without a finished transcript", async () => {
    expect((await get(`${API}/${await seed({ transcript: null })}/transcript`)).status).toBe(404);
    expect((await get(`${API}/${await seed({ transcript: "processing" })}/transcript`)).status).toBe(404);
  });
});
