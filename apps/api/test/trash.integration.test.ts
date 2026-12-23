import { purgeExpiredTrash } from "@server/modules/v1/videos/trash";
import { describe, expect, it } from "vitest";

import { daysAgo, insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

describe("trash", () => {
  it("moves a video to trash and back", async () => {
    const admin = await createSession({ role: "admin" });
    const member = await createSession({ role: "member", orgId: admin.orgId });
    const video = await insertVideo(admin.orgId);

    const { status } = await api.v1.videos({ id: video.id }).delete(undefined, { headers: admin.headers });
    expect(status).toBe(200);

    const { data: library } = await api.v1.videos.get({ query: {}, headers: admin.headers });
    expect(library?.videos).toHaveLength(0);
    const { data: trash } = await api.v1.videos.get({ query: { trashed: true }, headers: admin.headers });
    expect(trash?.videos.map((v) => v.id)).toEqual([video.id]);
    expect(trash?.videos[0]?.deletedAt).not.toBeNull();

    // API-16: restoring undoes a manager's decision, so it needs a manager too.
    const { status: refused } = await api.v1.videos({ id: video.id }).restore.post(undefined, {
      headers: member.headers,
    });
    expect(refused).toBe(403);
    const { status: restored } = await api.v1.videos({ id: video.id }).restore.post(undefined, {
      headers: admin.headers,
    });
    expect(restored).toBe(200);
    const { data: after } = await api.v1.videos.get({ query: {}, headers: admin.headers });
    expect(after?.videos.map((v) => v.id)).toEqual([video.id]);
    expect(after?.videos[0]?.deletedAt).toBeNull();
  });
});

async function seedProcessedVideo(orgId: string) {
  const video = await insertVideo(orgId, { status: "ready" });
  const keys = {
    raw: `raw/${orgId}/${video.id}.mp4`,
    playlist: `processed/${orgId}/${video.id}/master.m3u8`,
    segment: `processed/${orgId}/${video.id}/720p/seg-001.ts`,
    thumbnail: `thumbnails/${orgId}/${video.id}.jpg`,
    preview: `previews/${orgId}/${video.id}.webm`,
    captions: `captions/${orgId}/${video.id}/en.vtt`,
    // A caption file no asset row points at any more (e.g. left by a run in another language).
    staleCaptions: `captions/${orgId}/${video.id}/de.vtt`,
    audio: `audio/${orgId}/${video.id}.mp3`,
    storyboard: `storyboards/${orgId}/${video.id}/storyboard.vtt`,
    // Sprite sheets sit beside the storyboard VTT; no asset row points at them.
    storyboardSheet: `storyboards/${orgId}/${video.id}/sheet-0.jpg`,
  };
  for (const key of Object.values(keys)) storage().objects.add(key);
  await insertAsset(video.id, "hls_playlist", keys.playlist);
  await insertAsset(video.id, "thumbnail", keys.thumbnail);
  await insertAsset(video.id, "preview_gif", keys.preview);
  await insertAsset(video.id, "captions", keys.captions);
  await insertAsset(video.id, "audio", keys.audio);
  await insertAsset(video.id, "storyboard", keys.storyboard);
  return video;
}

describe("the trash list", () => {
  it("presigns the poster of a public video, which the playback routes refuse once trashed", async () => {
    const admin = await createSession({ role: "admin" });
    const video = await seedProcessedVideo(admin.orgId);
    await api.v1.videos({ id: video.id }).delete(undefined, { headers: admin.headers });

    const { data } = await api.v1.videos.get({ query: { trashed: true }, headers: admin.headers });

    expect(data?.videos[0]?.thumbnailUrl).toBe(
      `https://storage.test/thumbnails/${admin.orgId}/${video.id}.jpg?signed=1`,
    );
  });
});

describe("DELETE /api/v1/videos/:id/permanent", () => {
  it("is forbidden for members", async () => {
    const session = await createSession({ role: "member" });
    const video = await seedProcessedVideo(session.orgId);

    const { status } = await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: session.headers });
    expect(status).toBe(403);
    expect(storage().objects.size).toBe(10);
  });

  it("lets a member discard their own unfinished draft, nothing else", async () => {
    const owner = await createSession({ role: "owner" });
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const colleague = await createSession({ role: "member", orgId: owner.orgId });
    const draft = await insertVideo(owner.orgId, { status: "draft", uploaderId: member.userId });
    const othersDraft = await insertVideo(owner.orgId, { status: "draft", uploaderId: colleague.userId });
    const processing = await insertVideo(owner.orgId, { status: "processing", uploaderId: member.userId });

    for (const refused of [othersDraft, processing]) {
      const { status } = await api.v1.videos({ id: refused.id }).permanent.delete(undefined, {
        headers: member.headers,
      });
      expect(status).toBe(403);
    }

    const { status } = await api.v1.videos({ id: draft.id }).permanent.delete(undefined, { headers: member.headers });
    expect(status).toBe(200);
    const { status: gone } = await api.v1.videos({ id: draft.id }).get({ headers: owner.headers });
    expect(gone).toBe(404);
  });

  it("removes the video and every stored object (audio and captions included), leaving other videos alone", async () => {
    const session = await createSession({ role: "owner" });
    const doomed = await seedProcessedVideo(session.orgId);
    const kept = await seedProcessedVideo(session.orgId);

    const { status } = await api.v1.videos({ id: doomed.id }).permanent.delete(undefined, {
      headers: session.headers,
    });
    expect(status).toBe(200);

    expect([...storage().objects].filter((k) => k.includes(doomed.id))).toEqual([]);
    expect([...storage().objects].filter((k) => k.includes(kept.id))).toHaveLength(10);
    const { status: gone } = await api.v1.videos({ id: doomed.id }).get({ headers: session.headers });
    expect(gone).toBe(404);
  });
});

describe("trash purge", () => {
  it("permanently deletes only videos trashed longer than 30 days", async () => {
    const session = await createSession();
    const expired = await insertVideo(session.orgId, { deletedAt: daysAgo(31) });
    const recent = await insertVideo(session.orgId, { deletedAt: daysAgo(29) });
    const live = await insertVideo(session.orgId);
    storage().objects.add(`raw/${session.orgId}/${expired.id}.mp4`);

    const purged = await purgeExpiredTrash(new Date());
    expect(purged).toBe(1);

    expect(storage().objects.size).toBe(0);
    const { status: expiredStatus } = await api.v1.videos({ id: expired.id }).get({ headers: session.headers });
    expect(expiredStatus).toBe(404);
    for (const id of [recent.id, live.id]) {
      const { status } = await api.v1.videos({ id }).get({ headers: session.headers });
      expect(status).toBe(200);
    }
  });

  it("removes at most one batch per run, oldest first", async () => {
    const session = await createSession();
    const oldest = await insertVideo(session.orgId, { deletedAt: daysAgo(40) });
    const older = await insertVideo(session.orgId, { deletedAt: daysAgo(35) });
    const old = await insertVideo(session.orgId, { deletedAt: daysAgo(31) });

    expect(await purgeExpiredTrash(new Date(), { limit: 2 })).toBe(2);

    for (const id of [oldest.id, older.id]) {
      const { status } = await api.v1.videos({ id }).get({ headers: session.headers });
      expect(status).toBe(404);
    }
    const { status } = await api.v1.videos({ id: old.id }).get({ headers: session.headers });
    expect(status).toBe(200);
  });

  it("keeps each organization's trash for its own retention period", async () => {
    const short = await createSession();
    const standard = await createSession();
    const { status } = await api.v1.organization.settings.patch({ trashRetentionDays: 7 }, { headers: short.headers });
    expect(status).toBe(200);
    const shortExpired = await insertVideo(short.orgId, { deletedAt: daysAgo(8) });
    const shortRecent = await insertVideo(short.orgId, { deletedAt: daysAgo(6) });
    const standardKept = await insertVideo(standard.orgId, { deletedAt: daysAgo(8) });

    expect(await purgeExpiredTrash(new Date())).toBe(1);

    const { status: gone } = await api.v1.videos({ id: shortExpired.id }).get({ headers: short.headers });
    expect(gone).toBe(404);
    const { status: recent } = await api.v1.videos({ id: shortRecent.id }).get({ headers: short.headers });
    expect(recent).toBe(200);
    const { status: kept } = await api.v1.videos({ id: standardKept.id }).get({ headers: standard.headers });
    expect(kept).toBe(200);
  });
});

describe("trash retention setting (DATA-17)", () => {
  it("keeps every trashed video with a retention of 0 days (legal hold)", async () => {
    const orgId = await createOrganization();
    await insertVideo(orgId, { deletedAt: daysAgo(400) });
    expect(await purgeExpiredTrash(new Date(), { instanceDays: 0 })).toBe(0);
  });
});
