/** A private video plays only with a playback token minted by the API. */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { firstUri, parseJson } from "../src/lib/http.ts";

let videoId = "";
let playbackId = "";
let mintToken: () => Promise<string>;

beforeAll(async () => {
  const tenant = await newTenant("signed");
  const video = await tenant.api.uploadReadyVideo({ title: "Signed playback", visibility: "private" });
  videoId = video.id;
  playbackId = video.playbackId;
  mintToken = async () => {
    const minted = await parseJson(
      await tenant.api.request("POST", `/api/v1/videos/${videoId}/playback-token`, { ttlSeconds: 600 }),
      z.object({ token: z.string(), expiresAt: z.string() }),
      "mint a playback token",
    );
    return minted.token;
  };
});

function base64url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

describe("signed playback", () => {
  it("refuses the video without a token", async () => {
    expect((await fetch(`${urls.api}/api/v1/playback/${playbackId}`)).status).toBe(401);
    expect((await fetch(`${urls.api}/api/v1/playback/${playbackId}/master.m3u8`)).status).toBe(401);
  });

  it("refuses a token that was not signed by the instance", async () => {
    const forged = [base64url('{"alg":"HS256"}'), base64url('{"sub":"pb_forged"}'), base64url("signature")].join(".");
    expect((await fetch(`${urls.api}/api/v1/playback/${playbackId}?token=${forged}`)).status).toBe(403);
  });

  it("plays it with a minted token, which every playback URL carries", async () => {
    const token = await mintToken();
    const metadata = await parseJson(
      await fetch(`${urls.api}/api/v1/playback/${playbackId}?token=${encodeURIComponent(token)}`),
      z.object({ status: z.literal("ready"), playbackUrl: z.string() }),
      "signed playback metadata",
    );
    expect(new URL(metadata.playbackUrl).searchParams.get("token")).toBe(token);

    const master = await fetch(metadata.playbackUrl);
    expect(master.status).toBe(200);
    expect(master.headers.get("cache-control")).toContain("no-store");
    const renditionUrl = new URL(firstUri(await master.text()), metadata.playbackUrl);
    expect(renditionUrl.searchParams.get("token")).toBe(token);
    const rendition = await fetch(renditionUrl);
    expect(rendition.status).toBe(200);
    const segment = await fetch(new URL(firstUri(await rendition.text()), renditionUrl));
    expect(segment.status).toBe(200);
  });
});
