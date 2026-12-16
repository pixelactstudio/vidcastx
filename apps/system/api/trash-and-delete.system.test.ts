/** Trash stops playback and can be undone; permanent deletion removes the video for good. */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant, Video } from "../src/lib/api-client.ts";
import { urls, WEBHOOK_TARGET } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";
import { waitForEvent } from "../src/lib/webhook-receiver.ts";

let tenant: Tenant;
let video: Video & { playbackId: string };

beforeAll(async () => {
  tenant = await newTenant("trash");
  await parseJson(
    await tenant.api.request("POST", "/api/v1/webhooks", {
      url: WEBHOOK_TARGET,
      events: ["video.trashed", "video.deleted"],
    }),
    z.object({ id: z.string() }),
    "register a webhook",
  );
  video = await tenant.api.uploadReadyVideo({ title: "Trash and delete" });
});

const playbackStatus = async () => (await fetch(`${urls.api}/api/v1/playback/${video.playbackId}`)).status;

describe("trash and delete", () => {
  it("moves the video to the trash, where it stops playing and fires video.trashed", async () => {
    expect((await tenant.api.request("DELETE", `/api/v1/videos/${video.id}`)).status).toBe(200);

    expect(await playbackStatus()).toBe(404);
    const trash = await parseJson(
      await tenant.api.request("GET", "/api/v1/videos?trashed=true"),
      z.object({ videos: z.array(z.object({ id: z.string() })) }),
      "list the trash",
    );
    expect(trash.videos.map((item) => item.id)).toEqual([video.id]);
    await waitForEvent("video.trashed", video.id);
  });

  it("restores it from the trash, playing again", async () => {
    expect((await tenant.api.request("POST", `/api/v1/videos/${video.id}/restore`)).status).toBe(200);
    expect(await playbackStatus()).toBe(200);
  });

  it("deletes it permanently and fires video.deleted", async () => {
    expect((await tenant.api.request("DELETE", `/api/v1/videos/${video.id}`)).status).toBe(200);
    expect((await tenant.api.request("DELETE", `/api/v1/videos/${video.id}/permanent`)).status).toBe(200);

    expect((await tenant.api.request("GET", `/api/v1/videos/${video.id}`)).status).toBe(404);
    expect(await playbackStatus()).toBe(404);
    await waitForEvent("video.deleted", video.id);
  });
});
