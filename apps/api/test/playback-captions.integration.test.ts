import { app } from "@server/app";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { db } from "@vidcastx/database/client";
import { videoChapters } from "@vidcastx/database/schema/transcript-schema";
import { assets } from "@vidcastx/database/schema/video-schema";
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

/** A ready video with HLS output, optionally with English captions and two chapters. */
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
  const captionsKey = `captions/${orgId}/${video.id}/en.vtt`;
  if (options.captions ?? true) {
    await db
      .insert(assets)
      .values({ videoId: video.id, type: "captions", storageKey: captionsKey, language: "en", label: "English" });
    fake.putText(captionsKey, "WEBVTT\n");
    await db.insert(videoChapters).values([
      { videoId: video.id, timestamp: 60, endTimestamp: 125, title: "Lighting", sortOrder: 1 },
      { videoId: video.id, timestamp: 0, endTimestamp: 60, title: "Intro", sortOrder: 0 },
    ]);
  }
  return { video, captionsKey, playbackId: video.playbackId };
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
    expect(body.captions).toEqual([{ language: "en", label: "English", url: `${API}/${playbackId}/captions/en.vtt` }]);
  });

  it("adds a subtitles rendition to the master playlist", async () => {
    const { playbackId } = await seedVideo(storage());

    const master = await (await get(`${API}/${playbackId}/master.m3u8`)).text();

    expect(master).toContain(
      `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="${API}/${playbackId}/subtitles/en.m3u8"`,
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
    expect(res.headers.get("location")).toBe(`https://storage.test/${captionsKey}?signed=1`);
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
    const meta = Metadata.parse(await (await get(`${API}/${playbackId}?token=${token}`)).json());
    expect(meta.captions[0]?.url).toBe(`${API}/${playbackId}/captions/en.vtt?token=${token}`);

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
