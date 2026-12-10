import { describe, expect, it } from "vitest";

import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

const parts = [{ ETag: "etag-1", PartNumber: 1 }];

describe("multipart upload", () => {
  it("initialises, signs parts and lists uploaded parts for a draft", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const item = api.v1.videos({ id: video.id }).multipart;

    const { data: init } = await item.init.post({ contentType: "video/mp4" }, { headers: session.headers });
    // KNOWN-03: the storage key stays on the server.
    expect(Object.keys(init ?? {})).toEqual(["uploadId"]);
    const uploadId = init?.uploadId ?? "";

    const { data: signed } = await item["sign-part"].get({
      query: { uploadId, partNumber: 1 },
      headers: session.headers,
    });
    expect(signed?.url).toContain("part=1");
    expect(signed?.url).toContain("type=video%2Fmp4");
    expect(signed?.headers).toEqual({ "Content-Type": "video/mp4" });

    const { data: listed } = await item["list-parts"].get({ query: { uploadId }, headers: session.headers });
    expect(listed).toEqual([{ PartNumber: 1, ETag: "etag-1", Size: 1024 }]);
  });

  it("aborts the earlier session when the upload is started again (API-13)", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const item = api.v1.videos({ id: video.id }).multipart;

    await item.init.post({ contentType: "video/mp4" }, { headers: session.headers });
    expect(storage().sweptUploads).toEqual([]);
    await item.init.post({ contentType: "video/mp4" }, { headers: session.headers });

    expect(storage().sweptUploads).toEqual([`raw/${session.orgId}/${video.id}.mp4`]);
  });

  it("signs parts for the content type the upload was started with", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const item = api.v1.videos({ id: video.id }).multipart;

    const { data: init } = await item.init.post({ contentType: "video/webm" }, { headers: session.headers });
    const { data: signed } = await item["sign-part"].get({
      query: { uploadId: init?.uploadId ?? "", partNumber: 2 },
      headers: session.headers,
    });

    expect(signed?.headers).toEqual({ "Content-Type": "video/webm" });
    expect(signed?.url).toContain("type=video%2Fwebm");
  });

  it("refuses to sign a part before the upload is started", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart["sign-part"].get({ query: { uploadId: "u1", partNumber: 1 }, headers: session.headers });

    expect(status).toBe(409);
  });

  it("queues a draft once the object is confirmed in storage", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.complete.post({ uploadId: "u1", parts }, { headers: session.headers });
    expect(status).toBe(200);

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.status).toBe("queued");
  });

  it.each(["queued", "processing", "ready", "failed"] as const)("refuses to complete a %s video", async (state) => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: state });

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.complete.post({ uploadId: "u1", parts }, { headers: session.headers });
    expect(status).toBe(409);
    expect(storage().completedUploads).toEqual([]);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.status).toBe(state);
  });

  it("keeps the draft when the uploaded object is missing", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);
    storage().loseCompletedObjects = true;

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.complete.post({ uploadId: "u1", parts }, { headers: session.headers });
    expect(status).toBe(400);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.status).toBe("draft");
  });

  it("marks the video failed with a generic reason when the upload is aborted", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.abort.delete({ uploadId: "u1" }, { headers: session.headers });
    expect(status).toBe(200);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.status).toBe("failed");
    expect(data?.failureReason).toBe("Upload was cancelled");
  });

  describe("once the upload is no longer a draft", () => {
    const states: ("uploaded" | "queued" | "dispatched" | "processing" | "ready" | "failed")[] = [
      "uploaded",
      "queued",
      "dispatched",
      "processing",
      "ready",
      "failed",
    ];

    it.each(states)("refuses to start a new upload for a %s video", async (state) => {
      const session = await createSession({ role: "member" });
      const video = await insertVideo(session.orgId, { status: state });

      const { status } = await api.v1
        .videos({ id: video.id })
        .multipart.init.post({ contentType: "video/mp4" }, { headers: session.headers });

      expect(status).toBe(409);
      expect(storage().initiatedUploads).toEqual([]);
    });

    it.each(states)("refuses to sign a part for a %s video", async (state) => {
      const session = await createSession({ role: "member" });
      const video = await insertVideo(session.orgId, { status: state });

      const { status } = await api.v1
        .videos({ id: video.id })
        .multipart["sign-part"].get({ query: { uploadId: "u1", partNumber: 1 }, headers: session.headers });

      expect(status).toBe(409);
    });

    it.each(states)("refuses to list parts for a %s video", async (state) => {
      const session = await createSession({ role: "member" });
      const video = await insertVideo(session.orgId, { status: state });

      const { status } = await api.v1
        .videos({ id: video.id })
        .multipart["list-parts"].get({ query: { uploadId: "u1" }, headers: session.headers });

      expect(status).toBe(409);
    });

    it.each(states)("refuses to abort a %s video and leaves it untouched", async (state) => {
      const session = await createSession({ role: "member" });
      const video = await insertVideo(session.orgId, { status: state });

      const { status } = await api.v1
        .videos({ id: video.id })
        .multipart.abort.delete({ uploadId: "u1" }, { headers: session.headers });

      expect(status).toBe(409);
      expect(storage().abortedUploads).toEqual([]);
      const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
      expect(data?.status).toBe(state);
    });
  });
});

describe("the upload size limit (UPLOAD_MAX_BYTES)", () => {
  const LIMIT = 1024 * 1024;

  it("refuses an upload whose declared size is over the limit before starting it", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.init.post({ contentType: "video/mp4", size: LIMIT + 1 }, { headers: session.headers });

    expect(status).toBe(413);
    expect(storage().initiatedUploads).toEqual([]);
  });

  it("refuses to sign a part number above 10,000, the most S3 allows", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    const item = api.v1.videos({ id: video.id }).multipart;
    const { data: init } = await item.init.post({ contentType: "video/mp4" }, { headers: session.headers });

    const { status } = await item["sign-part"].get({
      query: { uploadId: init?.uploadId ?? "", partNumber: 10_001 },
      headers: session.headers,
    });

    expect(status).toBe(400);
  });

  it("deletes a completed file over the limit and keeps the draft", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    storage().completedObjectSize = LIMIT + 1;

    const { status, error } = await api.v1
      .videos({ id: video.id })
      .multipart.complete.post({ uploadId: "u1", parts }, { headers: session.headers });

    expect(status).toBe(413);
    expect(error?.value).toEqual({ error: "The file is larger than this server accepts (1 MiB)" });
    expect(storage().objects.has(video.masterAccessUrl ?? "")).toBe(false);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data?.status).toBe("draft");
  });

  it("queues a file exactly at the limit", async () => {
    const session = await createSession({ role: "member" });
    const video = await insertVideo(session.orgId);
    storage().completedObjectSize = LIMIT;

    const { status } = await api.v1
      .videos({ id: video.id })
      .multipart.complete.post({ uploadId: "u1", parts }, { headers: session.headers });

    expect(status).toBe(200);
  });
});
