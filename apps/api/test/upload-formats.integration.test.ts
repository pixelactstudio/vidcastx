import { VideoService } from "@server/modules/v1/videos/service";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

describe("accepted upload formats (CFGM-12)", () => {
  it.each([
    ["master.mxf", "application/mxf"],
    ["broadcast.ts", "video/mp2t"],
    ["camera.dv", "application/octet-stream"],
  ])("accepts %s declared as %s", async (filename, contentType) => {
    const owner = await createSession();

    const { status, data } = await api.v1.videos.post({ filename, contentType }, { headers: owner.headers });

    expect(status).toBe(200);
    const extension = filename.split(".").at(-1) ?? "";
    const [row] = await db
      .select({ key: videos.masterAccessUrl })
      .from(videos)
      .where(eq(videos.id, data?.data.id ?? ""));
    expect(row?.key).toBe(`raw/${owner.orgId}/${data?.data.id ?? ""}.${extension}`);
  });

  it("refuses a type that is not a video container's, whatever the extension", async () => {
    const owner = await createSession();

    const { status } = await api.v1.videos.post(
      { filename: "page.mp4", contentType: "text/html" },
      { headers: owner.headers },
    );

    expect(status).toBe(400);
  });
});

describe("the server's upload size cap (CFGM-12)", () => {
  it("deletes a completed upload over the limit and fails its video", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId);
    const key = video.masterAccessUrl ?? "";
    storage().putBytes(key, new Uint8Array(10));

    const result = await VideoService.completeMultipart(video, "upload-1", [{ ETag: "etag-1", PartNumber: 1 }], 5);

    expect(result).toEqual(expect.objectContaining({ ok: false, code: 413 }));
    expect(storage().objects.has(key)).toBe(false);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(data?.status).toBe("failed");
    expect(data?.failureReason).toBe("File is larger than the upload limit");
  });

  it("queues an upload within the limit", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId);
    storage().putBytes(video.masterAccessUrl ?? "", new Uint8Array(5));

    const result = await VideoService.completeMultipart(video, "upload-1", [{ ETag: "etag-1", PartNumber: 1 }], 5);

    expect(result.ok).toBe(true);
  });
});
