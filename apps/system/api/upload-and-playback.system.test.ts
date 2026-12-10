/** Upload a clip through the API, let the transcoder process it, and play it the way a player does. */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { newTenant, testClip } from "../src/lib/api-client.ts";
import { firstUri, parseJson } from "../src/lib/http.ts";

let tenant: Tenant;

beforeAll(async () => {
  tenant = await newTenant("upload");
});

describe("upload, transcode and play", () => {
  let videoId = "";
  let playbackId = "";

  it("creates a draft video and uploads the file straight to storage", async () => {
    const video = await tenant.api.createVideo({ title: "Upload and play" });
    expect(video.status).toBe("draft");
    videoId = video.id;

    await tenant.api.upload(videoId, await testClip());

    expect(["queued", "dispatched", "processing", "ready"]).toContain((await tenant.api.getVideo(videoId)).status);
  });

  it("transcodes it until it is ready, with a playback id", async () => {
    const ready = await tenant.api.waitUntilReady(videoId);
    expect(ready.playbackId).toMatch(/^pb_/);
    playbackId = ready.playbackId;
  });

  it("plays it: metadata, master playlist, rendition playlist and a segment from storage", async () => {
    const metadata = await parseJson(
      await fetch(`${urls.api}/api/v1/playback/${playbackId}`),
      z.object({ status: z.literal("ready"), playbackUrl: z.string(), duration: z.number().nullable() }),
      "playback metadata",
    );
    expect(metadata.duration).toBeGreaterThan(7);

    const master = await (await fetch(metadata.playbackUrl)).text();
    expect(master.startsWith("#EXTM3U")).toBe(true);
    const renditionUrl = new URL(firstUri(master), metadata.playbackUrl);
    const rendition = await fetch(renditionUrl);
    expect(rendition.status).toBe(200);

    // Segments are presigned URLs on the public storage address, fetched straight from the bucket.
    const segmentUrl = new URL(firstUri(await rendition.text()), renditionUrl);
    expect(segmentUrl.origin).toBe(urls.storage);
    const segment = await fetch(segmentUrl);
    expect(segment.status).toBe(200);
    expect((await segment.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it("redirects the thumbnail to a loadable image", async () => {
    const redirect = await fetch(`${urls.api}/api/v1/playback/${playbackId}/thumbnail.jpg`, { redirect: "manual" });
    expect(redirect.status).toBe(302);
    const image = await fetch(redirect.headers.get("location") ?? "");
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toContain("image/");
  });

  it("has a storyboard for scrub previews whose sheets load from storage", async () => {
    const metadata = await parseJson(
      await fetch(`${urls.api}/api/v1/playback/${playbackId}`),
      z.object({ storyboardUrl: z.string() }),
      "playback metadata with a storyboard",
    );
    expect(new URL(metadata.storyboardUrl).pathname).toBe(`/api/v1/playback/${playbackId}/storyboard.vtt`);

    const storyboard = await fetch(metadata.storyboardUrl);
    expect(storyboard.status).toBe(200);
    expect(storyboard.headers.get("content-type")).toContain("text/vtt");
    const vtt = await storyboard.text();
    expect(vtt.startsWith("WEBVTT")).toBe(true);

    // Every cue points at a region of a presigned sheet: `…sheet-0.jpg?…#xywh=x,y,w,h`.
    const targets = vtt.split("\n").filter((line) => line.includes("#xywh="));
    expect(targets.length).toBeGreaterThan(2);
    const sheetUrl = new URL(targets[0] ?? "");
    expect(sheetUrl.origin).toBe(urls.storage);
    expect(sheetUrl.hash).toMatch(/^#xywh=0,0,160,\d+$/);
    const sheet = await fetch(sheetUrl);
    expect(sheet.status).toBe(200);
    expect(sheet.headers.get("content-type")).toContain("image/jpeg");
  });

  it("lists the video in the organization's library", async () => {
    const list = await parseJson(
      await tenant.api.request("GET", "/api/v1/videos"),
      z.object({ total: z.number(), videos: z.array(z.object({ id: z.string(), status: z.string() })) }),
      "list videos",
    );
    expect(list.videos).toEqual([expect.objectContaining({ id: videoId, status: "ready" })]);
  });
});
