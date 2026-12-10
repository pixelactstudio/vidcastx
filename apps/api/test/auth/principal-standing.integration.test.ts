import { sessionStanding } from "@server/auth/principal";
import { beforeEach, describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

import { createOrganization, createSession } from "../helpers/auth";

beforeEach(async () => {
  await resetDatabase();
});

describe("sessionStanding", () => {
  it("gives a member their most privileged role", async () => {
    const session = await createSession({ role: "admin" });
    await db
      .update(member)
      .set({ role: "member,admin" })
      .where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    expect(await sessionStanding(session.userId, session.orgId)).toEqual({
      ok: true,
      principal: { userId: session.userId, orgId: session.orgId, role: "admin", apiKeyId: null, scopes: null },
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
});
