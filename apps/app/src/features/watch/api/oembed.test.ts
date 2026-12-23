import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { PlaybackInfo, PlaybackPageSettings } from "#app/features/watch/api/playback.functions";
import { handleOembed } from "#app/features/watch/api/oembed";
import { loadPlayback, loadPlaybackSettings } from "#app/features/watch/api/playback.functions";

vi.mock("#app/features/watch/api/playback.functions", () => ({ loadPlayback: vi.fn(), loadPlaybackSettings: vi.fn() }));

const APP = "https://vidcast.example.com";
const WATCH = `${APP}/v/pb_abc`;

const PLAYBACK: PlaybackInfo = {
  playbackId: "pb_abc",
  title: "Launch keynote",
  description: "The whole story.",
  status: "ready",
  duration: 60,
  resolution: "1080p",
  aspectRatio: "16:9",
  posterUrl: "https://api.example.com/api/v1/playback/pb_abc/thumbnail.jpg",
  previewUrl: null,
  playbackUrl: "https://api.example.com/api/v1/playback/pb_abc/master.m3u8",
  storyboardUrl: null,
  createdAt: new Date("2026-01-01"),
  live: false,
  liveStatus: null,
  liveLatency: null,
  dvrWindowSeconds: null,
  startedAt: null,
  lastSessionEndedAt: null,
  recordingPlaybackId: null,
  recordingToken: null,
  webrtcUrl: null,
  hasVideo: true,
  downloads: [],
};

const SETTINGS: PlaybackPageSettings = {
  access: "public",
  watchPage: true,
  embed: true,
  embedDomains: [],
  branding: { name: null, logoUrl: null, accentColor: null, playerColor: null },
};

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return z.record(z.string(), z.unknown()).parse(await response.json());
}

function get(query: Record<string, string>): Promise<Response> {
  const url = new URL(`${APP}/oembed`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return handleOembed(new Request(url), { appUrl: APP, productName: "Vidcastx" });
}

beforeEach(() => {
  vi.mocked(loadPlayback).mockReset();
  vi.mocked(loadPlayback).mockResolvedValue({ ok: true, playback: PLAYBACK });
  vi.mocked(loadPlaybackSettings).mockReset();
  vi.mocked(loadPlaybackSettings).mockResolvedValue(SETTINGS);
});

describe("handleOembed", () => {
  it("describes a public video as an oEmbed video", async () => {
    const response = await get({ url: WATCH, format: "json" });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      version: "1.0",
      type: "video",
      provider_name: "Vidcastx",
      provider_url: "https://vidcast.example.com",
      title: "Launch keynote",
      thumbnail_url: "https://api.example.com/api/v1/playback/pb_abc/thumbnail.jpg",
      width: 640,
      height: 360,
      html: '<iframe src="https://vidcast.example.com/embed/pb_abc" title="Launch keynote" width="640" height="360" style="border:0" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>',
    });
  });

  it("looks the video up without a token, by the playback ID in the link", async () => {
    await get({ url: WATCH });
    expect(loadPlayback).toHaveBeenCalledWith({ data: { playbackId: "pb_abc" } });
  });

  it("accepts an embed link, a start time and a trailing slash on the watch link", async () => {
    for (const url of [`${APP}/embed/pb_abc`, `${WATCH}?t=30`, `${WATCH}/`]) {
      expect((await get({ url })).status).toBe(200);
    }
  });

  it("leaves out the thumbnail when the video has no poster", async () => {
    vi.mocked(loadPlayback).mockResolvedValue({ ok: true, playback: { ...PLAYBACK, posterUrl: null } });
    const body = await bodyOf(await get({ url: WATCH }));
    expect(body).not.toHaveProperty("thumbnail_url");
  });

  it("scales the embed down to maxwidth", async () => {
    const body = await bodyOf(await get({ url: WATCH, maxwidth: "320" }));
    expect(body).toMatchObject({ width: 320, height: 180 });
    expect(body.html).toContain('width="320" height="180"');
  });

  it("scales the embed down to maxheight", async () => {
    const body = await bodyOf(await get({ url: WATCH, maxheight: "180" }));
    expect(body).toMatchObject({ width: 320, height: 180 });
  });

  it("fits both maxwidth and maxheight", async () => {
    const body = await bodyOf(await get({ url: WATCH, maxwidth: "1000", maxheight: "90" }));
    expect(body).toMatchObject({ width: 160, height: 90 });
  });

  it("ignores a maxwidth that is not a positive number", async () => {
    for (const maxwidth of ["abc", "0", "-5", ""]) {
      expect(await (await get({ url: WATCH, maxwidth })).json()).toMatchObject({ width: 640, height: 360 });
    }
  });

  it("answers 404 for a private (signed) video", async () => {
    vi.mocked(loadPlayback).mockResolvedValue({ ok: false, failure: "needs-token" });
    const response = await get({ url: WATCH });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it("answers 404 for an unknown video", async () => {
    vi.mocked(loadPlayback).mockResolvedValue({ ok: false, failure: "not-found" });
    expect((await get({ url: WATCH })).status).toBe(404);
  });

  it.each([
    ["is missing", {}],
    ["is not a URL", { url: "not a url" }],
    ["is not a watch link", { url: `${APP}/sign-in` }],
    ["has a malformed playback ID", { url: `${APP}/v/not-a-playback-id` }],
    ["is on another site", { url: "https://elsewhere.example.com/v/pb_abc" }],
  ])("answers 404 when the url %s", async (_name, query) => {
    const response = await get(query);
    expect(response.status).toBe(404);
    expect(loadPlayback).not.toHaveBeenCalled();
  });

  it("answers 501 for a format other than json", async () => {
    expect((await get({ url: WATCH, format: "xml" })).status).toBe(501);
  });

  it("names the organization's brand as the provider", async () => {
    vi.mocked(loadPlaybackSettings).mockResolvedValue({
      ...SETTINGS,
      branding: { ...SETTINGS.branding, name: "Acme" },
    });
    expect(await bodyOf(await get({ url: WATCH }))).toMatchObject({ provider_name: "Acme" });
  });

  it.each([
    ["watch page", { watchPage: false }],
    ["embed", { embed: false }],
  ])("answers 404 when the video's %s is turned off", async (_name, change) => {
    vi.mocked(loadPlaybackSettings).mockResolvedValue({ ...SETTINGS, ...change });
    expect((await get({ url: WATCH })).status).toBe(404);
  });

  it("answers 404 when the page settings say there is no such video", async () => {
    vi.mocked(loadPlaybackSettings).mockResolvedValue("missing");
    expect((await get({ url: WATCH })).status).toBe(404);
  });

  it("still describes the video when its page settings cannot be read", async () => {
    vi.mocked(loadPlaybackSettings).mockResolvedValue(null);
    expect((await get({ url: WATCH })).status).toBe(200);
  });

  it("answers 502 when the API cannot be reached", async () => {
    vi.mocked(loadPlayback).mockResolvedValue({ ok: false, failure: "unavailable" });
    expect((await get({ url: WATCH })).status).toBe(502);
  });
});
