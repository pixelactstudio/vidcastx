import { app } from "@server/app";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "../helpers/auth";
import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();

beforeEach(() => {
  setWebhookEnqueuer(() => Promise.resolve());
});

const ENGLISH = "WEBVTT\n\n00:00.000 --> 00:02.000\nHello there.\n";
const SPANISH = "WEBVTT\n\n00:00.000 --> 00:02.000\nHola.\n";

async function readyVideo(session: TestSession) {
  const video = await insertVideo(session.orgId, { status: "ready", visibility: "public", duration: 60 });
  const master = `processed/${session.orgId}/${video.id}/master.m3u8`;
  await insertAsset(video.id, "hls_playlist", master);
  storage().putText(master, "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\n0_playlist.m3u8\n");
  return video;
}

function captionsOf(videoId: string) {
  return api.v1.videos({ id: videoId }).captions;
}

describe("caption tracks", () => {
  it("uploads a track, lists it, and plays it", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);

    const { data: empty } = await captionsOf(video.id).get({ headers: owner.headers });
    expect(empty).toEqual({ captions: [] });

    const key = `captions/${owner.orgId}/${video.id}/en.uploaded.vtt`;
    const uploaded = await captionsOf(video.id).post(
      { language: "en", vtt: ENGLISH.replaceAll("\n", "\r\n") },
      { headers: owner.headers },
    );
    expect(uploaded.status).toBe(200);
    expect(uploaded.data).toMatchObject({
      language: "en",
      label: "English",
      source: "uploaded",
      url: `https://storage.test/${key}?signed=1`,
    });
    expect(storage().texts.get(key)).toBe(ENGLISH);
    expect(storage().contentTypes.get(key)).toBe("text/vtt; charset=utf-8");

    const { data: listed } = await captionsOf(video.id).get({ headers: owner.headers });
    expect(listed?.captions.map((track) => [track.language, track.source])).toEqual([["en", "uploaded"]]);
    expect(JSON.stringify(listed)).not.toContain("storageKey");

    const meta = await api.v1.playback({ playbackId: video.playbackId }).get({ query: {} });
    expect(meta.data?.captions?.map((track) => track.language)).toEqual(["en"]);
  });

  it("replaces the track in the same language and keeps the others", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: owner.headers });
    await captionsOf(video.id).post({ language: "es", label: "Español", vtt: SPANISH }, { headers: owner.headers });

    const replaced = await captionsOf(video.id).post(
      { language: "en", label: "English (SDH)", vtt: "WEBVTT\n\n00:00.000 --> 00:02.000\n[Door creaks]\n" },
      { headers: owner.headers },
    );

    expect(replaced.status).toBe(200);
    const rows = await db
      .select({ language: captionTracks.language, label: captionTracks.label })
      .from(captionTracks)
      .where(eq(captionTracks.videoId, video.id));
    expect(rows.toSorted((a, b) => a.language.localeCompare(b.language))).toEqual([
      { language: "en", label: "English (SDH)" },
      { language: "es", label: "Español" },
    ]);
    expect(storage().texts.get(`captions/${owner.orgId}/${video.id}/en.uploaded.vtt`)).toContain("[Door creaks]");

    const master = await (
      await app.handle(new Request(`http://localhost:4001/api/v1/playback/${video.playbackId}/master.m3u8`))
    ).text();
    expect(master).toContain('NAME="English (SDH)",LANGUAGE="en"');
    expect(master).toContain('NAME="Español",LANGUAGE="es"');
  });

  it("marks one track the default, forced or SDH, and says so in the playlist and metadata (CFGO-05)", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: owner.headers });
    await captionsOf(video.id).post({ language: "es", vtt: SPANISH }, { headers: owner.headers });

    const english = await captionsOf(video.id)({ language: "en" }).patch(
      { default: true, kind: "captions", label: "English (SDH)" },
      { headers: owner.headers },
    );
    expect(english.status).toBe(200);
    expect(english.data).toMatchObject({ language: "en", label: "English (SDH)", kind: "captions", default: true });

    // One default per video: making Spanish the default clears English.
    await captionsOf(video.id)({ language: "es" }).patch({ default: true, forced: true }, { headers: owner.headers });
    const { data: listed } = await captionsOf(video.id).get({ headers: owner.headers });
    expect(listed?.captions.map((track) => [track.language, track.default, track.forced, track.kind])).toEqual([
      ["en", false, false, "captions"],
      ["es", true, true, "subtitles"],
    ]);

    const master = await (
      await app.handle(new Request(`http://localhost:4001/api/v1/playback/${video.playbackId}/master.m3u8`))
    ).text();
    expect(master).toContain(
      'NAME="English (SDH)",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,CHARACTERISTICS="public.accessibility.transcribes-spoken-dialog,public.accessibility.describes-music-and-sound",URI=',
    );
    expect(master).toContain('LANGUAGE="es",DEFAULT=YES,AUTOSELECT=YES,FORCED=YES,URI=');

    const meta = await api.v1.playback({ playbackId: video.playbackId }).get({ query: {} });
    expect(meta.data?.captions?.map((track) => [track.language, track.default])).toEqual([
      ["en", false],
      ["es", true],
    ]);
  });

  it("refuses settings for a language without a track and changes only the fields sent", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);

    expect(
      (await captionsOf(video.id)({ language: "fr" }).patch({ default: true }, { headers: owner.headers })).status,
    ).toBe(404);
    await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: owner.headers });
    await captionsOf(video.id)({ language: "en" }).patch(
      { default: true, forced: true, kind: "captions" },
      { headers: owner.headers },
    );

    const renamed = await captionsOf(video.id)({ language: "en" }).patch(
      { label: "English (CC)" },
      { headers: owner.headers },
    );
    expect(renamed.data).toMatchObject({ label: "English (CC)", default: true, forced: true, kind: "captions" });
    const empty = await captionsOf(video.id)({ language: "en" }).patch({}, { headers: owner.headers });
    expect(empty.status).toBe(200);
    expect(empty.data).toMatchObject({ label: "English (CC)", default: true, forced: true, kind: "captions" });
  });

  it("deletes a track and its file", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: owner.headers });
    const key = `captions/${owner.orgId}/${video.id}/en.uploaded.vtt`;
    expect(storage().objects.has(key)).toBe(true);

    const deleted = await captionsOf(video.id)({ language: "en" }).delete({}, { headers: owner.headers });

    expect(deleted.status).toBe(200);
    expect(deleted.data).toEqual({ status: "deleted", language: "en" });
    expect(storage().objects.has(key)).toBe(false);
    expect((await captionsOf(video.id).get({ headers: owner.headers })).data).toEqual({ captions: [] });
    const again = await captionsOf(video.id)({ language: "en" }).delete({}, { headers: owner.headers });
    expect(again.status).toBe(404);
  });

  it("refuses files that are not WebVTT, bad languages and files over 1 MB", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const post = (body: { language: string; vtt: string }) =>
      captionsOf(video.id).post(body, { headers: owner.headers });

    const srt = await post({ language: "en", vtt: "1\n00:00:00,000 --> 00:00:01,000\nHi\n" });
    expect(srt.status).toBe(400);
    expect(srt.error?.value).toEqual({ error: "Captions must be a WebVTT file starting with WEBVTT" });
    expect((await post({ language: "English", vtt: ENGLISH })).status).toBe(400);
    expect((await post({ language: "en", vtt: `${ENGLISH}${"x".repeat(1_000_000)}` })).status).toBe(400);
    expect(await db.select().from(captionTracks).where(eq(captionTracks.videoId, video.id))).toEqual([]);
  });

  it("lets members list tracks but not change them; API keys may", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const member = await createSession({ role: "member", orgId: owner.orgId });

    expect((await captionsOf(video.id).get({ headers: member.headers })).status).toBe(200);
    const upload = await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: member.headers });
    expect(upload.status).toBe(403);

    const { data: key } = await api.v1["api-keys"].post({ name: "CI" }, { headers: owner.headers });
    const apiKey = { authorization: `Bearer ${key?.secret ?? ""}` };
    expect((await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: apiKey })).status).toBe(200);
    const memberDelete = await captionsOf(video.id)({ language: "en" }).delete({}, { headers: member.headers });
    expect(memberDelete.status).toBe(403);
    expect((await captionsOf(video.id)({ language: "en" }).delete({}, { headers: apiKey })).status).toBe(200);
  });

  it("answers 404 for another organization's video and 409 for a trashed one", async () => {
    const owner = await createSession();
    const other = await createSession();
    const video = await readyVideo(owner);

    expect((await captionsOf(video.id).get({ headers: other.headers })).status).toBe(404);
    const foreign = await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: other.headers });
    expect(foreign.status).toBe(404);
    const foreignDelete = await captionsOf(video.id)({ language: "en" }).delete({}, { headers: other.headers });
    expect(foreignDelete.status).toBe(404);

    await api.v1.videos({ id: video.id }).delete({}, { headers: owner.headers });
    const trashed = await captionsOf(video.id).post({ language: "en", vtt: ENGLISH }, { headers: owner.headers });
    expect(trashed.status).toBe(409);
  });

  it("sends video.captions.ready with the track's language and source", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const endpointId = generateId("wh");
    await db.insert(webhooks).values({
      id: endpointId,
      orgId: owner.orgId,
      url: "https://hooks.example/captions",
      secret: "whsec_captions",
      events: ["video.captions.ready"],
    });

    await captionsOf(video.id).post({ language: "es", label: "Español", vtt: SPANISH }, { headers: owner.headers });

    const deliveries = await db
      .select({ eventType: webhookDeliveries.eventType, payload: webhookDeliveries.payload })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.endpointId, endpointId));
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      eventType: "video.captions.ready",
      payload: {
        type: "video.captions.ready",
        data: {
          video: { id: video.id, playbackId: video.playbackId },
          track: { language: "es", label: "Español", source: "uploaded" },
        },
      },
    });
  });
});
