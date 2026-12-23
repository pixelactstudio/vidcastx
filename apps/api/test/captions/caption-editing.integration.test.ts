import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { beforeEach, describe, expect, it } from "vitest";

import { insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "../helpers/auth";
import { useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { call } from "../helpers/http";

useTestApp();
beforeEach(() => {
  setWebhookEnqueuer(() => Promise.resolve());
});

const SRT = "1\n00:00:01,000 --> 00:00:02,000\nHello\n\n2\n00:00:03,000 --> 00:00:04,500\nWorld\n";

async function readyVideo(session: TestSession) {
  return insertVideo(session.orgId, { status: "ready", visibility: "public", duration: 60 });
}

describe("a transcript read from uploaded captions", () => {
  it("stands in for a missing one, for the team and for viewers", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const captions = `/videos/${video.id}/captions`;
    const transcript = async (path: string) => call("GET", path, { headers: owner.headers });
    expect((await transcript(`/videos/${video.id}/transcript`)).status).toBe(404);

    const vtt =
      "WEBVTT\n\n00:01.000 --> 00:02.000\n<v Ada>Hello <i>there</i>\n\n00:03.000 --> 00:04.500\nSalt &amp;\npepper\n";
    await call("POST", captions, { headers: owner.headers, body: { language: "nl", srt: SRT } });
    await call("POST", captions, { headers: owner.headers, body: { language: "en", vtt } });
    await call("PATCH", `${captions}/en`, { headers: owner.headers, body: { default: true } });

    const expected = {
      language: "en",
      text: "Hello there Salt & pepper",
      segments: [
        { start: 1, end: 2, text: "Hello there" },
        { start: 3, end: 4.5, text: "Salt & pepper" },
      ],
    };
    expect(await (await transcript(`/videos/${video.id}/transcript`)).json()).toEqual(expected);
    expect(await (await call("GET", `/playback/${video.playbackId}/transcript`)).json()).toEqual(expected);
    expect(await (await transcript(`/videos/${video.id}/insights`)).json()).toMatchObject({
      status: "disabled",
      transcript: { source: "captions", language: "en", confidence: null },
    });
    expect(await (await transcript(`/videos/${video.id}`)).json()).toMatchObject({
      accessibility: { transcript: true },
    });
    expect(await (await transcript("/accessibility/report")).json()).toMatchObject({ transcript: 1 });
  });
});

describe("caption editing", () => {
  it("uploads SRT, reads and saves cues, and downloads both formats", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const path = `/videos/${video.id}/captions`;

    const uploaded = await call("POST", path, { headers: owner.headers, body: { language: "en", srt: SRT } });
    expect(uploaded.status).toBe(200);
    expect(await uploaded.json()).toMatchObject({ language: "en", source: "uploaded", reviewed: true });

    const cues = await call("GET", `${path}/en/cues`, { headers: owner.headers });
    expect(await cues.json()).toMatchObject({
      language: "en",
      cues: [
        { start: 1, end: 2, text: "Hello" },
        { start: 3, end: 4.5, text: "World" },
      ],
    });

    const saved = await call("PUT", `${path}/en/cues`, {
      headers: owner.headers,
      body: {
        cues: [
          { start: 3, end: 4.5, text: "Everyone" },
          { start: 1, end: 2, text: "Hello" },
        ],
      },
    });
    expect(saved.status).toBe(200);

    const srt = await call("GET", `${path}/en/file?format=srt`, { headers: owner.headers });
    expect(srt.headers.get("content-disposition")).toContain(`${video.id}.en.srt`);
    expect(await srt.text()).toBe(
      "1\n00:00:01,000 --> 00:00:02,000\nHello\n\n2\n00:00:03,000 --> 00:00:04,500\nEveryone\n",
    );
    const vtt = await call("GET", `${path}/en/file`, { headers: owner.headers });
    expect(await vtt.text()).toMatch(/^WEBVTT/);
  });

  it("refuses cues that end before they start", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const response = await call("PUT", `/videos/${video.id}/captions/en/cues`, {
      headers: owner.headers,
      body: { cues: [{ start: 5, end: 4, text: "Backwards" }] },
    });
    expect(response.status).toBe(400);
  });

  it("marks a track reviewed or not, and the video's accessibility follows", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    await call("POST", `/videos/${video.id}/captions`, {
      headers: owner.headers,
      body: { language: "en", srt: SRT, reviewed: false },
    });
    const before = await call("GET", `/videos/${video.id}`, { headers: owner.headers });
    expect(await before.json()).toMatchObject({ accessibility: { captions: "auto", complete: false } });

    await call("PATCH", `/videos/${video.id}/captions/en`, { headers: owner.headers, body: { reviewed: true } });
    await call("PATCH", `/videos/${video.id}`, { headers: owner.headers, body: { audioDescription: "not_needed" } });

    const after = await call("GET", `/videos/${video.id}`, { headers: owner.headers });
    expect(await after.json()).toMatchObject({
      accessibility: { captions: "reviewed", audioDescription: "not_needed", complete: true },
    });

    const report = await call("GET", "/accessibility/report", { headers: owner.headers });
    expect(await report.json()).toMatchObject({ total: 1, complete: 1, captions: { reviewed: 1 } });
    const csv = await call("GET", "/accessibility/report.csv", { headers: owner.headers });
    const text = await csv.text();
    expect(text.split("\r\n")[0]).toBe(
      "video_id,title,playback_id,visibility,captions,transcript,audio_description,complete,created_at",
    );
    expect(text).toContain(`${video.id},Fixture video,${video.playbackId},public,reviewed,false,not_needed,true,`);
  });

  it("lets members read cues but not save them", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await readyVideo(owner);
    await call("POST", `/videos/${video.id}/captions`, { headers: owner.headers, body: { language: "en", srt: SRT } });

    expect((await call("GET", `/videos/${video.id}/captions/en/cues`, { headers: member.headers })).status).toBe(200);
    const saved = await call("PUT", `/videos/${video.id}/captions/en/cues`, {
      headers: member.headers,
      body: { cues: [{ start: 0, end: 1, text: "Nope" }] },
    });
    expect(saved.status).toBe(403);
  });
});
