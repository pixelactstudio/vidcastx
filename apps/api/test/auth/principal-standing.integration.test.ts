import { sessionStanding } from "@server/auth/principal";
import { beforeEach, describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { memberFolderAccess } from "@vidcastx/database/schema/access-schema";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

import { createOrganization, createSession } from "../helpers/auth";

beforeEach(async () => {
  await resetDatabase();
});

async function insertFolder(orgId: string, name: string, parentId: string | null = null): Promise<string> {
  const [row] = await db.insert(folders).values({ name, orgId, parentId }).returning({ id: folders.id });
  if (!row) throw new Error("folder was not created");
  return row.id;
}

describe("sessionStanding", () => {
  it("gives a member their most privileged role", async () => {
    const session = await createSession({ role: "admin" });
    await db
      .update(member)
      .set({ role: "member,admin" })
      .where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    expect(await sessionStanding(session.userId, session.orgId)).toEqual({
      ok: true,
      principal: {
        userId: session.userId,
        orgId: session.orgId,
        role: "admin",
        apiKeyId: null,
        folderIds: null,
        viaParent: false,
        scopes: null,
      },
    });
  });

  it("refuses an account scheduled for deletion", async () => {
    const session = await createSession();
    await db.update(user).set({ deletedAt: new Date() }).where(eq(user.id, session.userId));

    expect(await sessionStanding(session.userId, session.orgId)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses an organization being deleted, or gone", async () => {
    const session = await createSession();
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, session.orgId));

    expect(await sessionStanding(session.userId, session.orgId)).toEqual({ ok: false, reason: "org_deleted" });
    expect(await sessionStanding(session.userId, "org_missing")).toEqual({ ok: false, reason: "org_deleted" });
  });

  it("refuses someone who is not a member", async () => {
    const session = await createSession();
    const other = await createOrganization("Other");

    expect(await sessionStanding(session.userId, other)).toEqual({ ok: false, reason: "not_a_member" });
  });

  it("refuses a banned account until the ban expires (DATA-20)", async () => {
    const session = await createSession();
    await db.update(user).set({ banned: true }).where(eq(user.id, session.userId));
    expect(await sessionStanding(session.userId, session.orgId)).toEqual({ ok: false, reason: "unauthenticated" });

    await db
      .update(user)
      .set({ banExpires: new Date(Date.now() - 1000) })
      .where(eq(user.id, session.userId));
    expect((await sessionStanding(session.userId, session.orgId)).ok).toBe(true);
  });

  it("refuses a suspended organization (DATA-20)", async () => {
    const session = await createSession();
    await db.update(organization).set({ suspendedAt: new Date() }).where(eq(organization.id, session.orgId));

    expect(await sessionStanding(session.userId, session.orgId)).toEqual({ ok: false, reason: "org_suspended" });
  });

  it("requires two-factor when the organization does (DATA-09)", async () => {
    const session = await createSession({ role: "member" });
    await db.insert(organizationSettings).values({ orgId: session.orgId, requireTwoFactor: true });
    expect(await sessionStanding(session.userId, session.orgId)).toEqual({ ok: false, reason: "two_factor_required" });

    await db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, session.userId));
    expect((await sessionStanding(session.userId, session.orgId)).ok).toBe(true);
  });

  it("gives a parent's owners and admins the admin role in its children (MKT-21)", async () => {
    const parent = await createSession({ role: "owner" });
    const child = await createOrganization("Child");
    await db.update(organization).set({ parentOrganizationId: parent.orgId }).where(eq(organization.id, child));

    const standing = await sessionStanding(parent.userId, child);
    expect(standing).toMatchObject({ ok: true, principal: { orgId: child, role: "admin", viaParent: true } });

    const parentMember = await createSession({ role: "member", orgId: parent.orgId });
    expect(await sessionStanding(parentMember.userId, child)).toEqual({ ok: false, reason: "not_a_member" });

    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, parent.orgId));
    expect(await sessionStanding(parent.userId, child)).toEqual({ ok: false, reason: "not_a_member" });
  });

  it("limits a folder-restricted member to their folders and the folders inside them (MKT-16)", async () => {
    const session = await createSession({ role: "member" });
    const granted = await insertFolder(session.orgId, "Granted");
    const inside = await insertFolder(session.orgId, "Inside", granted);
    const other = await insertFolder(session.orgId, "Other");
    await db
      .update(member)
      .set({ folderRestricted: true })
      .where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    // Restricted with no folder left: nothing, never everything.
    expect(await sessionStanding(session.userId, session.orgId)).toMatchObject({
      ok: true,
      principal: { folderIds: [] },
    });

    await db.insert(memberFolderAccess).values({ orgId: session.orgId, userId: session.userId, folderId: granted });
    const standing = await sessionStanding(session.userId, session.orgId);
    if (!standing.ok) throw new Error("expected standing");
    expect(standing.principal.folderIds?.toSorted()).toEqual([granted, inside].toSorted());
    expect(standing.principal.folderIds).not.toContain(other);
  });

  it("never limits an admin to folders", async () => {
    const session = await createSession({ role: "admin" });
    await db
      .update(member)
      .set({ folderRestricted: true })
      .where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    expect(await sessionStanding(session.userId, session.orgId)).toMatchObject({
      ok: true,
      principal: { folderIds: null },
    });
  });
});
