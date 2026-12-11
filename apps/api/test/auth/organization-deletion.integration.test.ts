import { app } from "@server/app";
import { auth } from "@server/auth/server";
import { describe, expect, it } from "vitest";

import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();

const API = "http://localhost:4001/api/v1/playback";
const MASTER = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n0_playlist.m3u8\n";

async function seedPlayableVideo(orgId: string): Promise<string> {
  const video = await insertVideo(orgId, { status: "ready", visibility: "public" });
  const key = `processed/${orgId}/${video.id}/master.m3u8`;
  await insertAsset(video.id, "hls_playlist", key);
  storage().putText(key, MASTER);
  return video.playbackId;
}

function master(playbackId: string): Promise<Response> {
  return app.handle(new Request(`${API}/${playbackId}/master.m3u8`));
}

describe("deleting an organization", () => {
  it("stops its videos from playing at once, even when the lookup is cached", async () => {
    const owner = await createSession({ role: "owner" });
    const playbackId = await seedPlayableVideo(owner.orgId);
    expect((await master(playbackId)).status).toBe(200);

    // Better-Auth answers a scheduled (soft) deletion with an "OK" APIError.
    await auth.api
      .deleteOrganization({ body: { organizationId: owner.orgId }, headers: new Headers(owner.headers) })
      .catch((error: unknown) => error);

    expect((await master(playbackId)).status).toBe(404);
  });
});
