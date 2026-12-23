import type { MailMessage } from "@vidcastx/auth/email";
import { queuedMailSender } from "@server/email/sender";
import { signM2MToken } from "@server/modules/internal/token";
import { notifyVideoOutcome, setNotificationSender } from "@server/notifications/notify";
import { afterEach, describe, expect, it } from "vitest";

import { transcodeQueue } from "@vidcastx/queue";
import { transcodeJobId } from "@vidcastx/queue/types";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

afterEach(() => {
  setNotificationSender(queuedMailSender());
});

async function asTranscoder() {
  return { headers: { authorization: `Bearer ${await signM2MToken("worker-transcoder")}` } };
}

describe("a running transcode's details", () => {
  it("shows the source, the renditions and the worker, and plays from the first rendition on", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing", visibility: "public" });
    const report = api.internal.videos({ id: video.id }).transcode;
    const source = { codec: "h264", width: 3840, height: 2160, fps: 25, bytes: 1000 };

    await report.put({ worker: "transcoder-2", ffmpegVersion: "7.1", source }, await asTranscoder());
    await report.put({ renditions: ["1080p", "720p"] }, await asTranscoder());
    expect((await api.v1.playback({ playbackId: video.playbackId }).get()).status).toBe(409);
    const early = await report.put(
      { playbackKey: `processed/${owner.orgId}/${video.id}/master.m3u8`, duration: 90 },
      await asTranscoder(),
    );
    expect(early.status).toBe(200);

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(data).toMatchObject({
      status: "processing",
      source,
      renditions: ["1080p", "720p"],
      duration: 90,
      transcode: { worker: "transcoder-2", ffmpegVersion: "7.1" },
    });
    expect((await api.v1.playback({ playbackId: video.playbackId }).get()).status).toBe(200);
  });

  it("refuses a playlist outside the video's folders, and a video nobody is transcoding", async () => {
    const owner = await createSession();
    const busy = await insertVideo(owner.orgId, { status: "processing" });
    const ready = await insertVideo(owner.orgId, { status: "ready" });
    const stolen = await api.internal
      .videos({ id: busy.id })
      .transcode.put({ playbackKey: `processed/org_other/${busy.id}/master.m3u8` }, await asTranscoder());
    expect(stolen.status).toBe(400);
    const late = await api.internal
      .videos({ id: ready.id })
      .transcode.put({ renditions: ["720p"] }, await asTranscoder());
    expect(late.status).toBe(409);
  });

  it("reads each rendition's progress and the job's log", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing" });
    const job = await transcodeQueue.add(
      "process-video",
      { videoId: video.id, orgId: owner.orgId, userId: null, s3InputKey: "raw/x.mp4" },
      { jobId: transcodeJobId(video.id, 0) },
    );
    await job.updateProgress({ percent: 40, renditions: { "720p": 100, "480p": 20 } });
    await job.log("2026-12-21T10:00:00.000Z Encoding 720p");

    const { data } = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(data?.progress).toBe(40);
    expect(data?.transcode?.renditions).toEqual([
      { name: "720p", progress: 100 },
      { name: "480p", progress: 20 },
    ]);
    const log = await api.v1.videos({ id: video.id })["transcode-log"].get({ headers: owner.headers });
    expect(log.data?.lines).toEqual([{ at: new Date("2026-12-21T10:00:00.000Z"), message: "Encoding 720p" }]);
  });
});

describe("an uploaded poster", () => {
  it("replaces the frame at once, and goes away again", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const frame = `thumbnails/${owner.orgId}/${video.id}.jpg`;
    await insertAsset(video.id, "thumbnail", frame);
    storage().putBytes(frame, new Uint8Array([1]));
    const poster = api.v1.videos({ id: video.id }).poster;

    const uploaded = await poster.post(
      { image: new File([PNG], "poster.png", { type: "image/png" }) },
      { headers: owner.headers },
    );
    expect(uploaded.status).toBe(200);
    const after = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(after.data?.customPoster).toBe(true);
    expect(after.data?.thumbnailUrl).toMatch(/\.png\?/);

    expect((await poster.delete(undefined, { headers: owner.headers })).status).toBe(200);
    const restored = await api.v1.videos({ id: video.id }).get({ headers: owner.headers });
    expect(restored.data?.customPoster).toBe(false);
    expect(restored.data?.thumbnailUrl).toContain(frame);
    expect((await poster.delete(undefined, { headers: owner.headers })).status).toBe(409);
  });

  it("refuses a file that only claims to be an image, and someone who may not edit the video", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const poster = api.v1.videos({ id: video.id }).poster;
    const script = new File(["<script>"], "poster.png", { type: "image/png" });
    expect((await poster.post({ image: script }, { headers: owner.headers })).status).toBe(400);
    const image = new File([PNG], "poster.png", { type: "image/png" });
    expect((await poster.post({ image }, { headers: member.headers })).status).toBe(403);
  });
});

describe("chapters and summary written by a person", () => {
  it("replace the AI's and show in the insights", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready", duration: 100 });
    const item = api.v1.videos({ id: video.id });

    await item.chapters.put(
      {
        chapters: [
          { start: 40, title: "Pricing" },
          { start: 0, title: "Intro" },
        ],
      },
      { headers: owner.headers },
    );
    await item.summary.put({ short: "Short", text: "Long", keyPoints: ["One"] }, { headers: owner.headers });

    const { data } = await item.insights.get({ headers: owner.headers });
    expect(data?.chapters).toEqual([
      { start: 0, end: 40, title: "Intro" },
      { start: 40, end: 100, title: "Pricing" },
    ]);
    expect(data?.summary).toMatchObject({ short: "Short", text: "Long", keyPoints: ["One"] });
    const late = await item.chapters.put({ chapters: [{ start: 100, title: "Late" }] }, { headers: owner.headers });
    expect(late.status).toBe(400);
  });
});

describe("an email when one video is ready", () => {
  it("goes once to whoever asked, whatever their preferences", async () => {
    const sent: MailMessage[] = [];
    setNotificationSender({
      send: (message) => {
        sent.push(message);
        return Promise.resolve();
      },
    });
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "processing" });
    const item = api.v1.videos({ id: video.id });

    await item["ready-notification"].put({ enabled: true }, { headers: owner.headers });
    await item["ready-notification"].put({ enabled: true }, { headers: owner.headers });
    expect((await item.get({ headers: owner.headers })).data?.notifyWhenReady).toBe(true);
    await notifyVideoOutcome(video.id, "ready");
    await notifyVideoOutcome(video.id, "ready");

    expect(sent).toHaveLength(1);
  });
});
