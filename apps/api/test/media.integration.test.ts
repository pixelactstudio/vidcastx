import type { TranscodeJobData, VideoImageJobData } from "@vidcastx/queue/types";
import { app } from "@server/app";
import { env } from "@server/env";
import { imageSettings, setImageRenderer } from "@server/modules/v1/media/images";
import { setMediaJobEnqueuer } from "@server/modules/v1/media/jobs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { audioTracks, staticRenditions, videoHlsKeys } from "@vidcastx/database/schema/media-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import type { FakeObjectStorage } from "./helpers/fake-storage";
import { api, useTestApp } from "./helpers/app";
import { createLimitedSession, createSession } from "./helpers/auth";
import { addWebhookEndpoint, deliveredEventTypes, useRecordedWebhooks } from "./helpers/webhook-events";

const { storage } = useTestApp();
useRecordedWebhooks();

const PLAYBACK = "http://localhost:4001/api/v1/playback";

// The token endpoint is rate-limited per client IP, so the file reuses one token.
let token = "";
beforeAll(async () => {
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  token = data.access_token;
});
const machine = () => ({ headers: { authorization: `Bearer ${token}` } });

/** Jobs the media routes queued, instead of BullMQ. */
let queued: TranscodeJobData[] = [];
beforeEach(() => {
  queued = [];
  setMediaJobEnqueuer((job) => {
    queued.push(job);
    return Promise.resolve();
  });
});

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480,CODECS="avc1.64001e,mp4a.40.2"
480p_playlist.m3u8
`;

const ENCRYPTED_RENDITION = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-KEY:METHOD=AES-128,URI="vidcastx-key",IV=0x00000000000000000000000000000001
#EXTINF:6.000000,
480p_segment000.ts
#EXT-X-ENDLIST
`;

const AUDIO_PLAYLIST = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
segment000.ts
#EXT-X-ENDLIST
`;

/** A ready, public video with its ladder in (fake) storage and its source kept. */
async function readyVideo(
  fake: FakeObjectStorage,
  session: TestSession,
  overrides: Partial<typeof videos.$inferInsert> = {},
) {
  const video = await insertVideo(session.orgId, {
    status: "ready",
    visibility: "public",
    duration: 30,
    uploaderId: session.userId,
    ...overrides,
  });
  const dir = `processed/${session.orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  fake.putText(`${dir}/master.m3u8`, MASTER);
  fake.objects.add(video.masterAccessUrl ?? "");
  return { video, dir };
}

function get(path: string): Promise<Response> {
  return app.handle(new Request(`${PLAYBACK}/${path}`, { headers: { origin: "https://player.example" } }));
}

async function rowsOf(videoId: string) {
  return db.select().from(staticRenditions).where(eq(staticRenditions.videoId, videoId));
}

describe("clips (MKT-28)", () => {
  it("queues a clip of a ready video, cut from its kept source", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session, { title: "Keynote" });

    const { data, status } = await api.v1.videos.post(
      { input: { videoId: video.id, start: 5, end: 12.5 } },
      { headers: session.headers },
    );

    expect(status).toBe(200);
    expect(data?.data).toMatchObject({ title: "Keynote (clip)", status: "queued", clipOf: video.id, clipStart: 5 });
    expect(data?.data.clipEnd).toBe(12.5);
  });

  it("ends a clip at the end of its video", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);

    const { data } = await api.v1.videos.post(
      { title: "Ending", input: { videoId: video.id, start: 25, end: 90 } },
      { headers: session.headers },
    );

    expect(data?.data).toMatchObject({ title: "Ending", clipStart: 25, clipEnd: 30 });
  });

  it("refuses a clip that is too short, past the end, of an unknown or unready video, or without a source", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    const processing = await insertVideo(session.orgId, { status: "processing" });
    const gone = await insertVideo(session.orgId, { status: "ready", sourceDeletedAt: new Date() });
    const clip = (videoId: string, start: number, end: number) =>
      api.v1.videos.post({ input: { videoId, start, end } }, { headers: session.headers });

    expect((await clip(video.id, 3, 3.5)).status).toBe(400);
    expect((await clip(video.id, 31, 40)).status).toBe(400);
    expect((await clip("vid_unknown", 0, 5)).status).toBe(404);
    expect((await clip(processing.id, 0, 5)).status).toBe(409);
    expect((await clip(gone.id, 0, 5)).status).toBe(409);
    const both = await api.v1.videos.post(
      { filename: "a.mp4", input: { videoId: video.id, start: 0, end: 5 } },
      { headers: session.headers },
    );
    expect(both.status).toBe(400);
  });

  it("does not clip another organization's video", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const { video } = await readyVideo(storage(), owner);

    const { status } = await api.v1.videos.post(
      { input: { videoId: video.id, start: 0, end: 5 } },
      { headers: stranger.headers },
    );

    expect(status).toBe(404);
  });
});

describe("downloads (MKT-07)", () => {
  it("queues the missing downloads when mp4Support is turned on, and records them when they are ready", async () => {
    const session = await createSession();
    const endpoint = await addWebhookEndpoint(session.orgId);
    const { video } = await readyVideo(storage(), session);

    const patch = await api.v1
      .videos({ id: video.id })
      .patch({ mp4Support: "capped-1080p" }, { headers: session.headers });
    expect(patch.status).toBe(200);

    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      kind: "static_renditions",
      videoId: video.id,
      output: { staticRenditions: ["highest.mp4", "audio.m4a"] },
    });
    expect((await rowsOf(video.id)).map((row) => row.status)).toEqual(["preparing", "preparing"]);

    const mp4Key = `downloads/${session.orgId}/${video.id}/highest.mp4`;
    const report = await api.internal.videos({ id: video.id })["static-renditions"].put(
      {
        renditions: [
          { name: "highest.mp4", status: "ready", key: mp4Key, bytes: 2048, width: 1280, height: 720 },
          { name: "audio.m4a", status: "skipped" },
        ],
      },
      machine(),
    );
    expect(report.status).toBe(200);
    expect(await deliveredEventTypes(endpoint)).toContain("video.static_renditions.ready");

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.staticRenditions).toEqual([
      { name: "audio.m4a", status: "skipped", byteSize: null, width: null, height: null, url: null },
      {
        name: "highest.mp4",
        status: "ready",
        byteSize: 2048,
        width: 1280,
        height: 720,
        url: `${PLAYBACK}/${video.playbackId}/download/highest.mp4`,
      },
    ]);

    const download = await get(`${video.playbackId}/download/highest.mp4`);
    expect(download.status).toBe(302);
    const location = download.headers.get("location") ?? "";
    expect(location).toContain(mp4Key);
    expect(location).toContain(`download=${encodeURIComponent(`${video.title}.mp4`)}`);
    expect((await get(`${video.playbackId}/download/audio.m4a`)).status).toBe(404);
  });

  it("deletes the downloads mp4Support no longer asks for", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session, { mp4Support: "capped-1080p" });
    const mp4Key = `downloads/${session.orgId}/${video.id}/highest.mp4`;
    const m4aKey = `downloads/${session.orgId}/${video.id}/audio.m4a`;
    await db.insert(staticRenditions).values([
      { id: "srn_mp4", videoId: video.id, name: "highest.mp4", status: "ready", storageKey: mp4Key },
      { id: "srn_m4a", videoId: video.id, name: "audio.m4a", status: "ready", storageKey: m4aKey },
    ]);
    storage().objects.add(mp4Key);
    storage().objects.add(m4aKey);

    await api.v1.videos({ id: video.id }).patch({ mp4Support: "audio-only" }, { headers: session.headers });

    expect((await rowsOf(video.id)).map((row) => row.name)).toEqual(["audio.m4a"]);
    expect(storage().objects.has(mp4Key)).toBe(false);
    expect(storage().objects.has(m4aKey)).toBe(true);
    expect(queued).toEqual([]);
  });

  it("makes the MP4 alone, for a video and as an organization's default", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    await api.v1.videos({ id: video.id }).patch({ mp4Support: "video-only" }, { headers: session.headers });
    expect((await rowsOf(video.id)).map((row) => row.name)).toEqual(["highest.mp4"]);

    const settings = api.v1.organization.settings;
    const { data } = await settings.patch({ defaultMp4Support: "video-only" }, { headers: session.headers });
    expect(data?.defaultMp4Support).toBe("video-only");
  });

  it("keeps the downloads setting when an update leaves it out", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session, { mp4Support: "capped-1080p" });

    const { status } = await api.v1.videos({ id: video.id }).patch({ title: "Renamed" }, { headers: session.headers });

    expect(status).toBe(200);
    const [row] = await db.select({ mp4Support: videos.mp4Support }).from(videos).where(eq(videos.id, video.id));
    expect(row?.mp4Support).toBe("capped-1080p");
    expect(queued).toEqual([]);
  });

  it("refuses a download outside the video's folder, and one for a video that is not ready", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    const processing = await insertVideo(session.orgId, { status: "processing" });

    const misplaced = await api.internal
      .videos({ id: video.id })
      ["static-renditions"].put(
        { renditions: [{ name: "highest.mp4", status: "ready", key: `downloads/other/${video.id}/highest.mp4` }] },
        machine(),
      );
    expect(misplaced.status).toBe(400);
    const notReady = await api.internal
      .videos({ id: processing.id })
      ["static-renditions"].put({ renditions: [{ name: "audio.m4a", status: "failed" }] }, machine());
    expect(notReady.status).toBe(409);
  });

  it("follows the organization's default when the video has none", async () => {
    const session = await createSession();
    await db.insert(organizationSettings).values({ orgId: session.orgId, defaultMp4Support: "audio-only" });
    const { video } = await readyVideo(storage(), session);

    await api.v1.videos({ id: video.id }).patch({ mp4Support: null }, { headers: session.headers });

    expect(queued[0]?.output).toEqual({ staticRenditions: ["audio.m4a"] });
  });
});

describe("a ready report with media (TX-30, MKT-04, MKT-09)", () => {
  it("records the source's audio tracks, the downloads and the encryption key", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing", visibility: "public" });
    const dir = `processed/${session.orgId}/${video.id}`;
    const key = Buffer.alloc(16, 0xab).toString("hex");

    const { status } = await api.internal.videos({ id: video.id }).status.patch(
      {
        status: "ready",
        playbackKey: `${dir}/master.m3u8`,
        hasVideo: true,
        encryptionKey: key,
        audioTracks: [
          { index: 0, language: "eng", name: "English", role: "main", channels: 2, isDefault: true, playlistKey: null },
          {
            index: 1,
            language: "eng",
            name: "Audio description",
            role: "description",
            channels: 2,
            isDefault: false,
            playlistKey: `${dir}/audio1_playlist.m3u8`,
          },
        ],
        staticRenditions: [{ name: "audio.m4a", status: "failed" }],
      },
      machine(),
    );
    expect(status).toBe(200);
    storage().putText(`${dir}/master.m3u8`, MASTER);
    storage().putText(`${dir}/480p_playlist.m3u8`, ENCRYPTED_RENDITION);

    const tracks = await api.v1.videos({ id: video.id })["audio-tracks"].get({ headers: session.headers });
    expect(tracks.data?.audioTracks.map((track) => [track.name, track.role, track.source])).toEqual([
      ["English", "main", "source"],
      ["Audio description", "description", "source"],
    ]);

    const master = await (await get(`${video.playbackId}/master.m3u8`)).text();
    expect(master).toContain('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="eng",DEFAULT=YES');
    expect(master).toContain('CHARACTERISTICS="public.accessibility.describes-video"');
    expect(master).toContain(`${PLAYBACK}/${video.playbackId}/audio1_playlist.m3u8`);
    expect(master).toContain('AUDIO="aud"');

    const rendition = await (await get(`${video.playbackId}/480p_playlist.m3u8`)).text();
    expect(rendition).toContain(`URI="${PLAYBACK}/${video.playbackId}/key"`);

    const keyResponse = await get(`${video.playbackId}/key`);
    expect(keyResponse.status).toBe(200);
    expect(Buffer.from(await keyResponse.arrayBuffer()).toString("hex")).toBe(key);
    // Without DATA_ENCRYPTION_KEY the key is kept as hex; the key route reads either form.
    const [stored] = await db.select().from(videoHlsKeys).where(eq(videoHlsKeys.videoId, video.id));
    expect(stored?.sealedKey).toBe(key);

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data).toMatchObject({ hasVideo: true, encrypted: true });
    expect(data?.staticRenditions.map((rendition) => rendition.status)).toEqual(["failed"]);
  });

  it("serves no key for a video that is not encrypted", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);

    expect((await get(`${video.playbackId}/key`)).status).toBe(404);
  });

  it("refuses an audio playlist outside the video's ladder", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    const { status } = await api.internal.videos({ id: video.id }).status.patch(
      {
        status: "ready",
        playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`,
        audioTracks: [
          {
            index: 1,
            language: null,
            name: "Track 2",
            role: "alternate",
            channels: 2,
            isDefault: false,
            playlistKey: `processed/${session.orgId}/vid_other/audio1_playlist.m3u8`,
          },
        ],
      },
      machine(),
    );

    expect(status).toBe(400);
  });
});

describe("uploaded audio tracks (MKT-09)", () => {
  it("takes a file, queues it, records it ready and offers it in the master playlist", async () => {
    const session = await createSession();
    const { video, dir } = await readyVideo(storage(), session);
    const tracksOf = api.v1.videos({ id: video.id })["audio-tracks"];

    const created = await tracksOf.post(
      { filename: "dub.mp3", contentType: "audio/mpeg", language: "fr", role: "dub", size: 1000 },
      { headers: session.headers },
    );
    expect(created.status).toBe(200);
    const track = created.data?.audioTrack;
    if (!track) throw new Error("no track created");
    expect(track).toMatchObject({ name: "fr", language: "fr", role: "dub", source: "upload", status: "waiting" });
    expect(created.data?.upload.url).toContain("put=1");

    const folder = `audio-tracks/${session.orgId}/${video.id}/${track.id}`;
    const early = await tracksOf({ trackId: track.id }).complete.post(undefined, { headers: session.headers });
    expect(early.status).toBe(400);

    storage().putBytes(`${folder}/source.mp3`, new Uint8Array(1000));
    const completed = await tracksOf({ trackId: track.id }).complete.post(undefined, { headers: session.headers });
    expect(completed.status).toBe(200);
    expect(queued[0]).toMatchObject({
      kind: "audio_track",
      audioTrack: { trackId: track.id, uploadKey: `${folder}/source.mp3`, outputPrefix: folder },
    });
    const again = await tracksOf({ trackId: track.id }).complete.post(undefined, { headers: session.headers });
    expect(again.status).toBe(409);

    const outside = await api.internal
      .videos({ id: video.id })
      ["audio-tracks"]({ trackId: track.id })
      .put({ status: "ready", playlistKey: `${dir}/playlist.m3u8`, channels: 2 }, machine());
    expect(outside.status).toBe(400);
    const ready = await api.internal
      .videos({ id: video.id })
      ["audio-tracks"]({ trackId: track.id })
      .put({ status: "ready", playlistKey: `${folder}/playlist.m3u8`, channels: 2 }, machine());
    expect(ready.status).toBe(200);
    storage().putText(`${folder}/playlist.m3u8`, AUDIO_PLAYLIST);

    const master = await (await get(`${video.playbackId}/master.m3u8`)).text();
    // A video transcoded before source tracks were recorded offers its own audio next to the upload.
    expect(master).toContain('NAME="Original",DEFAULT=YES');
    expect(master).toContain(`NAME="fr",LANGUAGE="fr"`);
    expect(master).toContain(`URI="${PLAYBACK}/${video.playbackId}/audio/${track.id}.m3u8"`);
    const playlist = await get(`${video.playbackId}/audio/${track.id}.m3u8`);
    expect(playlist.status).toBe(200);
    expect(await playlist.text()).toContain(`${folder}/segment000.ts?signed=1`);
    expect((await get(`${video.playbackId}/audio/atr_unknown.m3u8`)).status).toBe(404);

    const renamed = await tracksOf({ trackId: track.id }).patch(
      { name: "Français", isDefault: true },
      { headers: session.headers },
    );
    expect(renamed.status).toBe(200);
    const list = await tracksOf.get({ headers: session.headers });
    // The role stays what it was when an update leaves it out.
    expect(list.data?.audioTracks).toEqual([
      expect.objectContaining({ name: "Français", isDefault: true, status: "ready", role: "dub" }) as unknown,
    ]);

    const deleted = await tracksOf({ trackId: track.id }).delete(undefined, { headers: session.headers });
    expect(deleted.status).toBe(200);
    expect(storage().objects.has(`${folder}/source.mp3`)).toBe(false);
    expect(await db.select().from(audioTracks).where(eq(audioTracks.videoId, video.id))).toEqual([]);
  });

  it("refuses a track for a video that is not ready, audio only or encrypted, and a file over the limit", async () => {
    const session = await createSession();
    const body = { filename: "dub.mp3", contentType: "audio/mpeg" };
    const add = (videoId: string, extra: Partial<{ size: number; filename: string }> = {}) =>
      api.v1.videos({ id: videoId })["audio-tracks"].post({ ...body, ...extra }, { headers: session.headers });
    const processing = await insertVideo(session.orgId, { status: "processing" });
    const { video: audioOnly } = await readyVideo(storage(), session, { hasVideo: false });
    const { video: encrypted } = await readyVideo(storage(), session, { encrypted: true });
    const { video } = await readyVideo(storage(), session);

    expect((await add(processing.id)).status).toBe(409);
    expect((await add(audioOnly.id)).status).toBe(409);
    expect((await add(encrypted.id)).status).toBe(409);
    expect((await add(video.id, { filename: "notes.txt" })).status).toBe(400);
    expect((await add(video.id, { size: 1024 ** 5 })).status).toBe(413);
  });

  it("keeps a member to the tracks of their own videos", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const { video } = await readyVideo(storage(), owner);

    const { status } = await api.v1
      .videos({ id: video.id })
      ["audio-tracks"].post({ filename: "dub.mp3", contentType: "audio/mpeg" }, { headers: member.headers });

    expect(status).toBe(403);
  });

  it("does not delete a track of the source file", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    await db.insert(audioTracks).values({ id: "atr_source", videoId: video.id, name: "Main", source: "source" });

    const { status } = await api.v1
      .videos({ id: video.id })
      ["audio-tracks"]({ trackId: "atr_source" })
      .delete(undefined, { headers: session.headers });

    expect(status).toBe(404);
  });
});

describe("replacing a video's file (MKT-44)", () => {
  it("swaps the new file in when it is ready, keeping the id and playback ID", async () => {
    const session = await createSession();
    const endpoint = await addWebhookEndpoint(session.orgId);
    const { video, dir } = await readyVideo(storage(), session, { title: "Launch" });
    storage().objects.add(`${dir}/480p_segment000.ts`);

    const started = await api.v1
      .videos({ id: video.id })
      .replace.post({ filename: "v2.mov" }, { headers: session.headers });
    expect(started.status).toBe(200);
    const replacementId = started.data?.replacementId ?? "";
    expect(started.data?.status).toBe("draft");

    const detail = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(detail.data?.replacement).toEqual({
      id: replacementId,
      status: "draft",
      filename: "v2.mov",
      failureReason: null,
    });
    const library = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(library.data?.videos.map((row) => row.id)).toEqual([video.id]);

    await db.update(videos).set({ status: "processing" }).where(eq(videos.id, replacementId));
    const next = `processed/${session.orgId}/${replacementId}`;
    const ready = await api.internal
      .videos({ id: replacementId })
      .status.patch({ status: "ready", playbackKey: `${next}/master.m3u8`, duration: 12, hasVideo: true }, machine());
    expect(ready.status).toBe(200);

    const [replacement] = await db.select().from(videos).where(eq(videos.id, replacementId));
    expect(replacement).toBeUndefined();
    const [original] = await db.select().from(videos).where(eq(videos.id, video.id));
    expect(original).toMatchObject({
      status: "ready",
      title: "Launch",
      playbackId: video.playbackId,
      duration: 12,
      storageId: replacementId,
      masterAccessUrl: `raw/${session.orgId}/${replacementId}.mov`,
    });
    const playlists = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(playlists.map((asset) => asset.storageKey)).toEqual([`${next}/master.m3u8`]);
    expect(storage().objects.has(`${dir}/480p_segment000.ts`)).toBe(false);
    expect(storage().objects.has(video.masterAccessUrl ?? "")).toBe(false);
    expect(await deliveredEventTypes(endpoint)).toContain("video.ready");
  });

  it("lets a member limited to some folders upload the new file of a video in them, and of no other", async () => {
    const owner = await createSession();
    const folder = await insertFolder(owner.orgId);
    const member = await createLimitedSession(owner.orgId, [folder.id]);
    const { video } = await readyVideo(storage(), owner, { uploaderId: member.userId, folderId: folder.id });
    const { video: elsewhere } = await readyVideo(storage(), owner);
    const other = await insertVideo(owner.orgId, { replacesVideoId: elsewhere.id });

    const started = await api.v1
      .videos({ id: video.id })
      .replace.post({ filename: "v2.mp4" }, { headers: member.headers });
    const upload = (id: string) =>
      api.v1.videos({ id }).multipart.init.post({ contentType: "video/mp4" }, { headers: member.headers });

    expect((await upload(started.data?.replacementId ?? "")).status).toBe(200);
    expect((await upload(other.id)).status).toBe(404);
  });

  it("discards a pending replacement for a new one, and cancels it", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    const replace = () =>
      api.v1.videos({ id: video.id }).replace.post({ filename: "v2.mp4" }, { headers: session.headers });

    const first = (await replace()).data?.replacementId ?? "";
    const second = (await replace()).data?.replacementId ?? "";
    expect(second).not.toBe(first);
    expect(await db.select().from(videos).where(eq(videos.replacesVideoId, video.id))).toHaveLength(1);

    const cancelled = await api.v1.videos({ id: video.id }).replacement.delete(undefined, { headers: session.headers });
    expect(cancelled.status).toBe(200);
    expect(await db.select().from(videos).where(eq(videos.replacesVideoId, video.id))).toEqual([]);
  });

  it("refuses while a replacement is processing, and for a video that is not ready or failed", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);
    await insertVideo(session.orgId, { status: "processing", replacesVideoId: video.id });
    const queuedVideo = await insertVideo(session.orgId, { status: "queued" });
    const replace = (id: string, filename = "v2.mp4") =>
      api.v1.videos({ id }).replace.post({ filename }, { headers: session.headers });

    expect((await replace(video.id)).status).toBe(409);
    expect((await replace(queuedVideo.id)).status).toBe(409);
    const { video: other } = await readyVideo(storage(), session);
    expect((await replace(other.id, "notes.txt")).status).toBe(400);
  });
});

describe("images (API-24)", () => {
  /** Renders by writing the output object at once, and remembers the jobs. */
  let renders: VideoImageJobData[] = [];
  beforeEach(() => {
    renders = [];
    imageSettings.pollMs = 5;
    setImageRenderer({
      enqueue: (job) => {
        renders.push(job);
        storage().objects.add(job.outputKey);
        return Promise.resolve();
      },
      state: () => Promise.resolve("pending"),
    });
  });

  it("renders a still at a time once, then serves it from storage", async () => {
    const session = await createSession();
    const { video, dir } = await readyVideo(storage(), session);

    const first = await get(`${video.playbackId}/thumbnail.jpg?time=12.34&width=320`);
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toContain(`images/${session.orgId}/${video.id}/`);
    expect(renders).toEqual([
      expect.objectContaining({
        kind: "still",
        format: "jpg",
        time: 12.3,
        width: 320,
        fit: "contain",
        playlistKey: `${dir}/master.m3u8`,
        sourceKey: null,
      }) as unknown,
    ]);

    const second = await get(`${video.playbackId}/thumbnail.jpg?time=12.3&width=320`);
    expect(second.status).toBe(302);
    expect(renders).toHaveLength(1);
  });

  it("renders an animated range, clamped to ten seconds", async () => {
    const session = await createSession();
    const { video } = await readyVideo(storage(), session);

    const response = await get(`${video.playbackId}/animated.webp?start=2&end=40`);

    expect(response.status).toBe(302);
    expect(renders[0]).toMatchObject({ kind: "animated", format: "webp", time: 2, end: 12 });
  });

  it("answers 404 for an audio-only video, and 502 when the render fails", async () => {
    const session = await createSession();
    const { video: audioOnly } = await readyVideo(storage(), session, { hasVideo: false });
    const { video } = await readyVideo(storage(), session);
    setImageRenderer({ enqueue: () => Promise.resolve(), state: () => Promise.resolve("failed") });

    expect((await get(`${audioOnly.playbackId}/thumbnail.png?time=1`)).status).toBe(404);
    expect((await get(`${video.playbackId}/thumbnail.png?time=1`)).status).toBe(502);
  });
});
