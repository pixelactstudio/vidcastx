import { auth } from "@server/auth/server";
import { purgeDeletedOrganizations, purgeDeletedUsers } from "@server/modules/internal/account-purge";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, session, user } from "@vidcastx/database/schema/auth-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { daysAgo, insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";

const { storage } = useTestApp();

async function organizationExists(id: string): Promise<boolean> {
  const rows = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, id));
  return rows.length > 0;
}

async function userExists(id: string): Promise<boolean> {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.id, id));
  return rows.length > 0;
}

describe("organization purge", () => {
  it("erases an organization 30 days after its deletion, with every file and row", async () => {
    const orgId = await createOrganization();
    const video = await insertVideo(orgId);
    const files = [
      `raw/${orgId}/${video.id}.mp4`,
      `processed/${orgId}/${video.id}/master.m3u8`,
      `thumbnails/${orgId}/${video.id}.jpg`,
      `captions/${orgId}/${video.id}/en.uploaded.vtt`,
    ];
    for (const key of files) storage().putText(key, "x");
    storage().putText("raw/org_other/vid_kept.mp4", "x");
    await db
      .update(organization)
      .set({ deletedAt: daysAgo(31) })
      .where(eq(organization.id, orgId));

    expect(await purgeDeletedOrganizations(new Date())).toBe(1);

    expect([...storage().objects]).toEqual(["raw/org_other/vid_kept.mp4"]);
    expect(await organizationExists(orgId)).toBe(false);
    expect(await db.select().from(videos).where(eq(videos.id, video.id))).toEqual([]);
  });

  it("keeps an organization inside its grace period", async () => {
    const orgId = await createOrganization();
    await db
      .update(organization)
      .set({ deletedAt: daysAgo(29) })
      .where(eq(organization.id, orgId));

    expect(await purgeDeletedOrganizations(new Date())).toBe(0);
    expect(await organizationExists(orgId)).toBe(true);
  });
});

describe("account purge", () => {
  it("erases an account 30 days after its deletion, and frees its email address", async () => {
    const admin = await createSession({ role: "admin" });
    const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, admin.userId));
    const email = row?.email ?? "";
    const video = await insertVideo(admin.orgId, { uploaderId: admin.userId });
    await db
      .update(user)
      .set({ deletedAt: daysAgo(31) })
      .where(eq(user.id, admin.userId));

    expect(await purgeDeletedUsers(new Date())).toBe(1);

    expect(await userExists(admin.userId)).toBe(false);
    expect(await db.select().from(session).where(eq(session.userId, admin.userId))).toEqual([]);
    expect(await db.select().from(member).where(eq(member.userId, admin.userId))).toEqual([]);
    const [kept] = await db.select({ uploaderId: videos.uploaderId }).from(videos).where(eq(videos.id, video.id));
    expect(kept).toEqual({ uploaderId: null });
    const again = await auth.api.signUpEmail({ body: { name: "Again", email, password: "correct-horse-battery" } });
    expect(again.user.email).toBe(email);
  });

  it("keeps an account inside its grace period", async () => {
    const admin = await createSession({ role: "admin" });
    await db
      .update(user)
      .set({ deletedAt: daysAgo(29) })
      .where(eq(user.id, admin.userId));

    expect(await purgeDeletedUsers(new Date())).toBe(0);
    expect(await userExists(admin.userId)).toBe(true);
  });
});
