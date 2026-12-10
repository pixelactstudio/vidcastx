import type { Mailer } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { invitation, member, organization } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const APP_URL = "http://localhost:4000";
const PASSWORD = "correct-horse-battery";

const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };

const auth = initAuth({
  baseURL: "http://localhost:4001",
  secret: "test-better-auth-secret-at-least-32-characters",
  trustedOrigins: [APP_URL],
  email: { mailer: silentMailer, appUrl: APP_URL, verificationRequired: false },
});

function cookieFrom(headers: Headers): Headers {
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

async function signedIn(email: string) {
  const { user } = await auth.api.signUpEmail({ body: { name: email, email, password: PASSWORD } });
  const { headers } = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  return { userId: user.id, headers: cookieFrom(headers) };
}

async function ownerWithOrganization() {
  const owner = await signedIn("owner@example.com");
  const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: owner.headers });
  return { owner, orgId: org.id };
}

function invite(headers: Headers, orgId: string, email: string) {
  return auth.api.createInvitation({ body: { email, role: "member", organizationId: orgId }, headers });
}

async function markDeleted(orgId: string) {
  await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, orgId));
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(async () => {
  await resetDatabase();
});

describe("an organization being deleted", () => {
  it("cannot invite anyone", async () => {
    const { owner, orgId } = await ownerWithOrganization();
    await markDeleted(orgId);

    const error = await failureOf(invite(owner.headers, orgId, "new@example.com"));

    expect(error).toMatchObject({ statusCode: 403, body: { code: "ORGANIZATION_DELETED" } });
  });

  it("does not take in someone who accepts an earlier invitation", async () => {
    const { owner, orgId } = await ownerWithOrganization();
    const { id: invitationId } = await invite(owner.headers, orgId, "alice@example.com");
    await markDeleted(orgId);
    const alice = await signedIn("alice@example.com");

    const error = await failureOf(auth.api.acceptInvitation({ body: { invitationId }, headers: alice.headers }));

    expect(error).toMatchObject({ statusCode: 403 });
    const members = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, orgId));
    expect(members.map((row) => row.userId)).not.toContain(alice.userId);
  });

  it("cannot be renamed", async () => {
    const { owner, orgId } = await ownerWithOrganization();
    await markDeleted(orgId);

    const error = await failureOf(
      auth.api.updateOrganization({
        body: { organizationId: orgId, data: { name: "Renamed" } },
        headers: owner.headers,
      }),
    );

    expect(error).toMatchObject({ statusCode: 403 });
  });
});

describe("invitation and member uniqueness", () => {
  it("re-invites an address whose invitation expired, cancelling the expired one", async () => {
    const { owner, orgId } = await ownerWithOrganization();
    const expired = await invite(owner.headers, orgId, "late@example.com");
    await db
      .update(invitation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitation.id, expired.id));

    const fresh = await invite(owner.headers, orgId, "late@example.com");

    const rows = await db
      .select({ id: invitation.id, status: invitation.status })
      .from(invitation)
      .where(eq(invitation.organizationId, orgId));
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: expired.id, status: "canceled" },
        { id: fresh.id, status: "pending" },
      ]),
    );
  });

  it("keeps a single pending invitation per address, whatever its case", async () => {
    const { owner, orgId } = await ownerWithOrganization();
    const first = await invite(owner.headers, orgId, "bob@example.com");

    // Better Auth stores the address in lower case, so another case is the same invitation.
    await expect(invite(owner.headers, orgId, "Bob@Example.com")).rejects.toMatchObject({ statusCode: 400 });

    const insert = db.insert(invitation).values({
      id: "inv_duplicate",
      organizationId: orgId,
      email: "bob@example.com",
      role: "member",
      status: "pending",
      expiresAt: new Date(Date.now() + 60_000),
      inviterId: owner.userId,
    });

    await expect(insert).rejects.toThrow();
    const pending = await db
      .select({ id: invitation.id })
      .from(invitation)
      .where(and(eq(invitation.organizationId, orgId), eq(invitation.status, "pending")));
    expect(pending).toEqual([{ id: first.id }]);
  });

  it("keeps a single membership per person and organization", async () => {
    const { owner, orgId } = await ownerWithOrganization();

    const insert = db.insert(member).values({
      id: "mem_duplicate",
      organizationId: orgId,
      userId: owner.userId,
      role: "member",
      createdAt: new Date(),
    });

    await expect(insert).rejects.toThrow();
  });
});
