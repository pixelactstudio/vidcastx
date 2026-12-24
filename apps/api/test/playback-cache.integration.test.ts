import type { VideoPlayable } from "@server/modules/v1/playback/service";
import { app } from "@server/app";
import { env } from "@server/env";
import { cachedPlayable, invalidatePlayable } from "@server/modules/v1/playback/cache";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

const API = "http://localhost:4001/api/v1/playback";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
0_playlist.m3u8
`;

const RETRANSCODED_MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720
0_playlist.m3u8
`;

const RENDITION = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:6.000000,
0_segment000.ts
#EXT-X-ENDLIST
`;

// The M2M token endpoint is rate-limited per IP, so the suite reuses one token.
let workerToken = "";
beforeAll(async () => {
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  workerToken = data.access_token;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function get(path: string): Promise<Response> {
  return app.handle(new Request(`${API}/${path}`));
}

async function title(playbackId: string): Promise<string | undefined> {
  const res = await get(playbackId);
  if (res.status !== 200) return undefined;
  const body: unknown = await res.json();
  return typeof body === "object" && body !== null && "title" in body && typeof body.title === "string"
    ? body.title
    : undefined;
}

/** A ready video with its playlists in (fake) storage. */
async function readyVideo(session: TestSession, visibility: "public" | "private" = "public") {
  const video = await insertVideo(session.orgId, { status: "ready", visibility, title: "Studio tour" });
  const dir = `processed/${session.orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  storage().putText(`${dir}/master.m3u8`, MASTER);
  storage().putText(`${dir}/0_playlist.m3u8`, RENDITION);
  return { video, dir, playbackId: video.playbackId };
}

function reportStatus(videoId: string, body: { status: "processing" | "ready" | "failed"; playbackKey?: string }) {
  return api.internal.videos({ id: videoId }).status.patch(body, {
    headers: { authorization: `Bearer ${workerToken}` },
  });
}

describe("playback cache", () => {
  it("serves a repeated playback request without querying the database", async () => {
    const session = await createSession();
    const { playbackId } = await readyVideo(session);
    expect((await get(playbackId)).status).toBe(200);

    const query = vi.spyOn(db.$client, "query");
    const res = await get(playbackId);

    expect(res.status).toBe(200);
    expect(query).not.toHaveBeenCalled();
  });

  it("reads each playlist file from storage once", async () => {
    const session = await createSession();
    const { playbackId } = await readyVideo(session);
    const readText = vi.spyOn(storage(), "readText");

    for (let i = 0; i < 3; i += 1) {
      expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
      expect((await get(`${playbackId}/0_playlist.m3u8`)).status).toBe(200);
    }

    expect(readText).toHaveBeenCalledTimes(2);
  });

  it("refuses tokenless playback as soon as a public video is made private", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session, "public");
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
    expect((await get(`${playbackId}/0_playlist.m3u8`)).status).toBe(200);
    expect((await get(playbackId)).status).toBe(200);

    await api.v1.videos({ id: video.id }).patch({ visibility: "private" }, { headers: session.headers });

    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(401);
    expect((await get(`${playbackId}/0_playlist.m3u8`)).status).toBe(401);
    expect((await get(playbackId)).status).toBe(401);
  });

  it("plays without a token as soon as a private video is made public", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session, "private");
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(401);

    await api.v1.videos({ id: video.id }).patch({ visibility: "public" }, { headers: session.headers });

    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
  });

  it("shows a new title on the next request", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session);
    expect(await title(playbackId)).toBe("Studio tour");

    await api.v1.videos({ id: video.id }).patch({ title: "Lighting basics" }, { headers: session.headers });

    expect(await title(playbackId)).toBe("Lighting basics");
  });

  it("stops playing on trash and plays again on restore", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session);
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);

    await api.v1.videos({ id: video.id }).delete(undefined, { headers: session.headers });
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(404);
    expect((await get(playbackId)).status).toBe(404);

    await api.v1.videos({ id: video.id }).restore.post(undefined, { headers: session.headers });
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
  });

  it("stops playing on permanent delete", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session);
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(200);
    expect((await get(`${playbackId}/0_playlist.m3u8`)).status).toBe(200);

    await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: session.headers });

    expect((await get(playbackId)).status).toBe(404);
    expect((await get(`${playbackId}/master.m3u8`)).status).toBe(404);
    expect((await get(`${playbackId}/0_playlist.m3u8`)).status).toBe(404);
  });

  it("plays as soon as the transcoder reports ready, and stays unplayable when it reports failed", async () => {
    const session = await createSession();
    const ready = await insertVideo(session.orgId, { status: "processing", visibility: "public" });
    const failed = await insertVideo(session.orgId, { status: "processing", visibility: "public" });
    const masterKey = `processed/${session.orgId}/${ready.id}/master.m3u8`;
    storage().putText(masterKey, MASTER);
    expect((await get(`${ready.playbackId}/master.m3u8`)).status).toBe(404);
    expect(await (await get(failed.playbackId)).json()).toMatchObject({ code: "not_ready" });

    expect((await reportStatus(ready.id, { status: "ready", playbackKey: masterKey })).status).toBe(200);
    expect((await reportStatus(failed.id, { status: "failed" })).status).toBe(200);

    expect((await get(`${ready.playbackId}/master.m3u8`)).status).toBe(200);
    expect(await (await get(failed.playbackId)).json()).toMatchObject({ code: "failed" });
  });

  it("serves the new playlists after a re-transcode writes over the old ones", async () => {
    const session = await createSession();
    const { video, dir, playbackId } = await readyVideo(session);
    expect(await (await get(`${playbackId}/master.m3u8`)).text()).toContain("RESOLUTION=1920x1080");

    // The video goes through the transcoder again and its output lands on the same keys.
    await db.update(videos).set({ status: "processing" }).where(eq(videos.id, video.id));
    storage().putText(`${dir}/master.m3u8`, RETRANSCODED_MASTER);
    expect((await reportStatus(video.id, { status: "ready", playbackKey: `${dir}/master.m3u8` })).status).toBe(200);

    const master = await (await get(`${playbackId}/master.m3u8`)).text();
    expect(master).toContain("RESOLUTION=1280x720");
    expect(master).not.toContain("RESOLUTION=1920x1080");
  });

  it("shows a backfilled storyboard on the next request", async () => {
    const session = await createSession();
    const { video, playbackId } = await readyVideo(session);
    const before = await api.v1.playback({ playbackId }).get({ query: {} });
    expect(before.data?.storyboardUrl).toBeNull();
    expect((await get(`${playbackId}/storyboard.vtt`)).status).toBe(404);

    // A storyboard-only job finishes and reports its VTT.
    const storyboardKey = `storyboards/${session.orgId}/${video.id}/storyboard.vtt`;
    storage().putText(storyboardKey, "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nsheet-0.jpg#xywh=0,0,160,90\n");
    const worker = { headers: { authorization: `Bearer ${workerToken}` } };
    const recorded = await api.internal.videos({ id: video.id }).storyboard.put({ storyboardKey }, worker);
    expect(recorded.status).toBe(200);

    const after = await api.v1.playback({ playbackId }).get({ query: {} });
    expect(after.data?.storyboardUrl).toBe(`${API}/${playbackId}/storyboard.vtt`);
    expect((await get(`${playbackId}/storyboard.vtt`)).status).toBe(200);
  });
});

/** A playable video for the direct cache tests. */
function playable(title: string): VideoPlayable {
  return {
    kind: "video",
    playbackId: "pb_race",
    videoPlaybackId: "pb_race",
    orgId: "org_cache",
    policy: "public",
    storageKeys: new Map([["hls_playlist", "processed/org/vid/master.m3u8"]]),
    playlistVersion: "1",
    storyboardVersion: null,
    title,
    description: null,
    duration: 10,
    resolution: null,
    aspectRatio: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    captions: [],
    chapters: [],
    videoId: "vid_race",
    hasVideo: true,
    encrypted: false,
    audioTracks: [],
    downloads: [],
    sourceKey: "raw/org_race/vid_race.mp4",
    storageId: "vid_race",
  };
}

describe("cachedPlayable", () => {
  it("does not cache a lookup that read the database before an invalidation", async () => {
    const playbackId = `pb_race${String(Date.now())}`;
    // The video changes (and the cache is invalidated) while this lookup is still reading the old row.
    const stale = await cachedPlayable(playbackId, async () => {
      await invalidatePlayable(playbackId);
      return { ...playable("Before"), playbackId };
    });
    expect(stale?.title).toBe("Before");

    const fresh = await cachedPlayable(playbackId, () => Promise.resolve({ ...playable("After"), playbackId }));
    expect(fresh?.title).toBe("After");
  });

  it("round-trips every field through the cache", async () => {
    const playbackId = `pb_trip${String(Date.now())}`;
    const original: VideoPlayable = {
      ...playable("Round trip"),
      playbackId,
      videoPlaybackId: playbackId,
      storageKeys: new Map([
        ["hls_playlist", "processed/org/vid/master.m3u8"],
        ["storyboard", "storyboards/org/vid/storyboard.vtt"],
      ]),
      storyboardVersion: "1765000000000",
      captions: [
        {
          language: "en",
          label: "English",
          storageKey: "captions/org/vid/en.generated.vtt",
          kind: "captions",
          isDefault: true,
          forced: false,
        },
      ],
      encrypted: true,
      audioTracks: [
        {
          id: "atr_main",
          name: "English",
          language: "en",
          role: "main",
          source: "source",
          playlistKey: null,
          isDefault: true,
        },
        {
          id: "atr_ad",
          name: "Audio description",
          language: "en",
          role: "description",
          source: "source",
          playlistKey: "processed/org/vid/audio1_playlist.m3u8",
          isDefault: false,
        },
      ],
      downloads: [{ name: "highest.mp4", storageKey: "downloads/org/vid/highest.mp4" }],
      sourceKey: null,
      storageId: "vid_other",
    };
    await cachedPlayable(playbackId, () => Promise.resolve(original));

    const cached = await cachedPlayable(playbackId, () => Promise.reject(new Error("should be cached")));
    expect(cached).toEqual(original);
  });
});
