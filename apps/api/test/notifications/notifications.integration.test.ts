import type { MailMessage } from "@vidcastx/auth/email";
import { notifyMemberJoined, notifyVideoOutcome, setNotificationSender } from "@server/notifications/notify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { queuedMailSender } from "@server/email/sender";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

let sent: MailMessage[] = [];
beforeEach(() => {
  sent = [];
  setNotificationSender({
    send: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  });
});
afterEach(() => {
  setNotificationSender(queuedMailSender());
});

async function emailOf(userId: string): Promise<string> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!row) throw new Error("no such user");
  return row.email;
}

async function insertVideo(orgId: string, uploaderId: string | null, status: "ready" | "failed" = "failed") {
  const [video] = await db
    .insert(videos)
    .values({ orgId, uploaderId, title: "Board meeting", status, errorReason: "Unsupported codec" })
    .returning();
  if (!video) throw new Error("insert failed");
  return video;
}

describe("notification settings (CFGO-11)", () => {
  it("starts from the defaults and keeps what is not sent", async () => {
    const owner = await createSession();
    const get = await api.v1.me.notifications.get({ headers: owner.headers });
    expect(get.data).toEqual({ videoFailed: true, videoReady: false, recordingReady: true, memberJoined: true });

    const patch = await api.v1.me.notifications.patch({ videoReady: true }, { headers: owner.headers });
    expect(patch.data).toEqual({ videoFailed: true, videoReady: true, recordingReady: true, memberJoined: true });
    const again = await api.v1.me.notifications.patch({ memberJoined: false }, { headers: owner.headers });
    expect(again.data).toMatchObject({ videoReady: true, memberJoined: false });
  });

  it("refuses anonymous callers", async () => {
    expect((await api.v1.me.notifications.get()).status).toBe(401);
  });
});

describe("video notifications (CFGO-11)", () => {
  it("emails the uploader when their video fails, with the reason", async () => {
    const uploader = await createSession({ role: "member" });
    const video = await insertVideo(uploader.orgId, uploader.userId);

    await notifyVideoOutcome(video.id, "failed");

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(await emailOf(uploader.userId));
    expect(sent[0]?.subject).toBe('"Board meeting" could not be processed');
    expect(sent[0]?.text).toContain("Reason: Unsupported codec");
    expect(sent[0]?.text).toContain(`/videos/${video.id}`);
  });

  it("sends nothing when the uploader turned it off, or for an API-key upload", async () => {
    const uploader = await createSession({ role: "member" });
    await api.v1.me.notifications.patch({ videoFailed: false }, { headers: uploader.headers });
    await notifyVideoOutcome((await insertVideo(uploader.orgId, uploader.userId)).id, "failed");
    await notifyVideoOutcome((await insertVideo(uploader.orgId, null)).id, "failed");

    expect(sent).toEqual([]);
  });

  it("sends a ready email only to someone who asked for it", async () => {
    const uploader = await createSession({ role: "member" });
    const video = await insertVideo(uploader.orgId, uploader.userId, "ready");
    await notifyVideoOutcome(video.id, "ready");
    expect(sent).toEqual([]);

    await api.v1.me.notifications.patch({ videoReady: true }, { headers: uploader.headers });
    await notifyVideoOutcome(video.id, "ready");
    expect(sent.map((message) => message.subject)).toEqual(['"Board meeting" is ready']);
  });

  it("tells the live stream's creator that its recording is ready", async () => {
    const creator = await createSession({ role: "admin" });
    const video = await insertVideo(creator.orgId, null, "ready");
    const [stream] = await db
      .insert(liveStreams)
      .values({ orgId: creator.orgId, createdBy: creator.userId, name: "Town hall", streamKeyHash: "0".repeat(64) })
      .returning();
    if (!stream) throw new Error("insert failed");
    await db.insert(liveSessions).values({ liveStreamId: stream.id, orgId: creator.orgId, recordingVideoId: video.id });

    await notifyVideoOutcome(video.id, "ready");

    expect(sent.map((message) => [message.to, message.subject])).toEqual([
      [await emailOf(creator.userId), "The recording of Town hall is ready"],
    ]);
  });
});

describe("member notifications (CFGO-11)", () => {
  it("emails the owners and admins who want it, not the newcomer or plain members", async () => {
    const owner = await createSession({ role: "owner" });
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    await createSession({ role: "member", orgId: owner.orgId });
    await api.v1.me.notifications.patch({ memberJoined: false }, { headers: admin.headers });
    const newcomer = await createSession({ role: "member", orgId: owner.orgId });

    await notifyMemberJoined(owner.orgId, newcomer.userId);

    expect(sent.map((message) => message.to)).toEqual([await emailOf(owner.userId)]);
    expect(sent[0]?.text).toContain(`${await emailOf(newcomer.userId)}) is now a member of`);
  });

  it("does nothing for someone who is not a member", async () => {
    const owner = await createSession({ role: "owner" });
    await notifyMemberJoined(owner.orgId, generateId("usr"));
    expect(sent).toEqual([]);
  });
});
