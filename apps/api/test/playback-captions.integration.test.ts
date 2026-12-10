import { app } from "@server/app";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { db } from "@vidcastx/database/client";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { videoChapters } from "@vidcastx/database/schema/transcript-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { FakeObjectStorage } from "./helpers/fake-storage";
import { useTestApp } from "./helpers/app";
import { createOrganization } from "./helpers/auth";

const { storage } = useTestApp();

const API = "http://localhost:4001/api/v1/playback";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"
0_playlist.m3u8
`;

const Metadata = z.object({
  chapters: z.array(z.object({ start: z.number(), title: z.string() })),
  captions: z.array(z.object({ language: z.string(), label: z.string(), url: z.string() })),
});

/**
 * A ready video with HLS output, optionally with two caption tracks (English,
 * generated first, then Spanish, uploaded) and two chapters.
 */
async function seedVideo(fake: FakeObjectStorage, options: { private?: boolean; captions?: boolean } = {}) {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, {
    status: "ready",
    visibility: options.private ? "private" : "public",
    duration: 125,
  });
  const dir = `processed/${orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  fake.putText(`${dir}/master.m3u8`, MASTER);
  const captionsKey = `captions/${orgId}/${video.id}/en.generated.vtt`;
  const spanishKey = `captions/${orgId}/${video.id}/es.uploaded.vtt`;
  if (options.captions ?? true) {
    await db.insert(captionTracks).values([
      {
        videoId: video.id,
        language: "en",
        label: "English",
        source: "generated",
        storageKey: captionsKey,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
      {
        videoId: video.id,
        language: "es",
        label: "Español",
        source: "uploaded",
        storageKey: spanishKey,
        createdAt: new Date("2026-01-02T00:00:00Z"),
      },
    ]);
    fake.putText(captionsKey, "WEBVTT\n");
    fake.putText(spanishKey, "WEBVTT\n");
    await db.insert(videoChapters).values([
      { videoId: video.id, timestamp: 60, endTimestamp: 125, title: "Lighting", sortOrder: 1 },
      { videoId: video.id, timestamp: 0, endTimestamp: 60, title: "Intro", sortOrder: 0 },
    ]);
  }
  return { video, captionsKey, spanishKey, playbackId: video.playbackId };
}

function get(url: string): Promise<Response> {
  return app.handle(new Request(url, { headers: { origin: "https://player.example" } }));
}

describe("captions and chapters on playback", () => {
  it("lists chapters in order and the caption track in the public metadata", async () => {
    const { playbackId } = await seedVideo(storage());

    const body = Metadata.parse(await (await get(`${API}/${playbackId}`)).json());

    expect(body.chapters).toEqual([
      { start: 0, title: "Intro" },
      { start: 60, title: "Lighting" },
    ]);
    expect(body.captions).toEqual([
      { language: "en", label: "English", url: `${API}/${playbackId}/captions/en.vtt` },
      { language: "es", label: "Español", url: `${API}/${playbackId}/captions/es.vtt` },
    ]);
  });

  it("adds one subtitles rendition per track to the master playlist", async () => {
    const { playbackId } = await seedVideo(storage());

    const master = await (await get(`${API}/${playbackId}/master.m3u8`)).text();

    expect(master).toContain(
      [
        `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="${API}/${playbackId}/subtitles/en.m3u8"`,
        `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Español",LANGUAGE="es",DEFAULT=NO,AUTOSELECT=YES,URI="${API}/${playbackId}/subtitles/es.m3u8"`,
        "#EXT-X-STREAM-INF:",
      ].join("\n"),
    );
    expect(master).toContain(`,SUBTITLES="subs"\n${API}/${playbackId}/0_playlist.m3u8`);
  });

  it("serves a subtitle playlist pointing at the presigned WebVTT file", async () => {
    const { playbackId, captionsKey } = await seedVideo(storage());

    const res = await get(`${API}/${playbackId}/subtitles/en.m3u8`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    const playlist = await res.text();
    expect(playlist).toContain("#EXTINF:125.000,\n");
    expect(playlist).toContain(`https://storage.test/${captionsKey}?signed=1&expires=7200`);
  });

  it("redirects the captions URL to the presigned WebVTT file", async () => {
    const { playbackId, captionsKey } = await seedVideo(storage());

    const res = await get(`${API}/${playbackId}/captions/en.vtt`);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`https://storage.test/${captionsKey}?signed=1&expires=7200`);
  });

  it("presigns a signed video's captions for no longer than its playback token", async () => {
    const { playbackId } = await seedVideo(storage(), { private: true });
    const { token } = await signPlaybackToken(playbackId, 90);

    const file = await get(`${API}/${playbackId}/captions/en.vtt?token=${token}`);
    expect(file.status).toBe(302);
    expect(Number(new URL(file.headers.get("location") ?? "").searchParams.get("expires"))).toBeLessThanOrEqual(90);
    const playlist = await (await get(`${API}/${playbackId}/subtitles/en.m3u8?token=${token}`)).text();
    // The token's expiry is in whole seconds and the requests take time on a busy runner: what matters is that the
    // segment URL lives about as long as the token, not the default 7200 s.
    const expires = Number(/expires=(\d+)\n/.exec(playlist)?.[1]);
    expect(expires).toBeGreaterThanOrEqual(80);
    expect(expires).toBeLessThanOrEqual(90);
  });

  it("looks up caption files and subtitle playlists by language", async () => {
    const { playbackId, spanishKey } = await seedVideo(storage());

    const file = await get(`${API}/${playbackId}/captions/es.vtt`);
    expect(file.headers.get("location")).toBe(`https://storage.test/${spanishKey}?signed=1&expires=7200`);
    const playlist = await (await get(`${API}/${playbackId}/subtitles/es.m3u8`)).text();
    expect(playlist).toContain(`https://storage.test/${spanishKey}?signed=1&expires=7200`);
  });

  it("404s for a language the video has no captions in", async () => {
    const { playbackId } = await seedVideo(storage());

    expect((await get(`${API}/${playbackId}/subtitles/fr.m3u8`)).status).toBe(404);
    expect((await get(`${API}/${playbackId}/captions/fr.vtt`)).status).toBe(404);
  });

  it("carries the token into subtitle and caption URLs of a signed video", async () => {
    const { playbackId } = await seedVideo(storage(), { private: true });
    const { token } = await signPlaybackToken(playbackId, 600);

    const master = await (await get(`${API}/${playbackId}/master.m3u8?token=${token}`)).text();
    expect(master).toContain(`URI="${API}/${playbackId}/subtitles/en.m3u8?token=${token}"`);
    expect(master).toContain(`URI="${API}/${playbackId}/subtitles/es.m3u8?token=${token}"`);
    const meta = Metadata.parse(await (await get(`${API}/${playbackId}?token=${token}`)).json());
    expect(meta.captions.map((track) => track.url)).toEqual([
      `${API}/${playbackId}/captions/en.vtt?token=${token}`,
      `${API}/${playbackId}/captions/es.vtt?token=${token}`,
    ]);

    expect((await get(`${API}/${playbackId}/subtitles/en.m3u8`)).status).toBe(401);
    expect((await get(`${API}/${playbackId}/subtitles/en.m3u8?token=${token}`)).status).toBe(200);
    expect((await get(`${API}/${playbackId}/captions/en.vtt`)).status).toBe(401);
  });

  it("leaves the master playlist untouched without captions", async () => {
    const { playbackId } = await seedVideo(storage(), { captions: false });

    const master = await (await get(`${API}/${playbackId}/master.m3u8`)).text();

    expect(master).not.toContain("SUBTITLES");
    expect(Metadata.parse(await (await get(`${API}/${playbackId}`)).json())).toEqual({ chapters: [], captions: [] });
  });
});
