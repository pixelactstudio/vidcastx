import type { MailSender } from "@vidcastx/auth/email";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { memberFolderAccess } from "@vidcastx/database/schema/access-schema";
import { member } from "@vidcastx/database/schema/auth-schema";
import { insertFolder, resetDatabase } from "@vidcastx/testing/fixtures";

const APP_URL = "http://localhost:4000";
const PASSWORD = "correct-horse-battery";

const silentMailer: MailSender = { send: () => Promise.resolve() };

function buildAuth(verificationRequired: boolean) {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: [APP_URL],
    email: { mailer: silentMailer, appUrl: APP_URL, verificationRequired },
  });
}

type TestAuth = ReturnType<typeof buildAuth>;

function cookieFrom(headers: Headers): Headers {
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

/** Sign up and sign in; `verified` sets the address's verification before the session starts. */
async function signedIn(auth: TestAuth, email: string, verified: boolean) {
  const context = await auth.$context;
  const { user } = await auth.api.signUpEmail({ body: { name: email, email, password: PASSWORD } });
  await context.internalAdapter.updateUser(user.id, { emailVerified: true });
  const { headers } = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  // Unverify through Better-Auth so the cached session sees it too.
  if (!verified) await context.internalAdapter.updateUser(user.id, { emailVerified: false });
  return { userId: user.id, headers: cookieFrom(headers) };
}

async function invite(auth: TestAuth, email: string) {
  const owner = await signedIn(auth, "owner@example.com", true);
  const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: owner.headers });
  const invitation = await auth.api.createInvitation({
    body: { email, role: "admin", organizationId: org.id },
    headers: owner.headers,
  });
  return { orgId: org.id, invitationId: invitation.id };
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

describe("invitations to an unverified address", () => {
  it("are never listed to the account that claims the address", async () => {
    const auth = buildAuth(false);
    await invite(auth, "alice@corp.example");
    const attacker = await signedIn(auth, "alice@corp.example", false);

    const error = await failureOf(auth.api.listUserInvitations({ headers: attacker.headers }));

    expect(error).toMatchObject({ statusCode: 403 });
  });

  it("cannot be accepted when the deployment requires verified addresses", async () => {
    const auth = buildAuth(true);
    const { orgId, invitationId } = await invite(auth, "alice@corp.example");
    const attacker = await signedIn(auth, "alice@corp.example", false);

    const error = await failureOf(auth.api.acceptInvitation({ body: { invitationId }, headers: attacker.headers }));

    expect(error).toMatchObject({ statusCode: 403 });
    const members = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, orgId));
    expect(members.map((row) => row.userId)).not.toContain(attacker.userId);
  });

  it("can be accepted through the link when the deployment does not verify addresses", async () => {
    const auth = buildAuth(false);
    const { orgId, invitationId } = await invite(auth, "alice@corp.example");
    const alice = await signedIn(auth, "alice@corp.example", false);

    await auth.api.acceptInvitation({ body: { invitationId }, headers: alice.headers });

    const members = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, orgId));
    expect(members.map((row) => row.userId)).toContain(alice.userId);
  });
});

describe("an invitation limited to folders", () => {
  it("gives the person that folder access when they accept", async () => {
    const auth = buildAuth(false);
    const owner = await signedIn(auth, "owner@example.com", true);
    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: owner.headers });
    const folder = await insertFolder(org.id);
    const invitation = await auth.api.createInvitation({
      body: { email: "sam@example.com", role: "member", organizationId: org.id, folderIds: folder.id },
      headers: owner.headers,
    });
    const sam = await signedIn(auth, "sam@example.com", true);

    await auth.api.acceptInvitation({ body: { invitationId: invitation.id }, headers: sam.headers });

    const [joined] = await db
      .select({ restricted: member.folderRestricted })
      .from(member)
      .where(eq(member.userId, sam.userId));
    expect(joined?.restricted).toBe(true);
    const grants = await db
      .select({ folderId: memberFolderAccess.folderId })
      .from(memberFolderAccess)
      .where(eq(memberFolderAccess.userId, sam.userId));
    expect(grants).toEqual([{ folderId: folder.id }]);
  });

  it("is refused for an admin, and for another organization's folder", async () => {
    const auth = buildAuth(false);
    const owner = await signedIn(auth, "owner@example.com", true);
    const other = await auth.api.createOrganization({ body: { name: "Other", slug: "other" }, headers: owner.headers });
    const org = await auth.api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers: owner.headers });
    const own = await insertFolder(org.id);
    const foreign = await insertFolder(other.id);
    const body = { email: "sam@example.com", organizationId: org.id };

    const admin = await failureOf(
      auth.api.createInvitation({ body: { ...body, role: "admin", folderIds: own.id }, headers: owner.headers }),
    );
    expect(admin).toMatchObject({ statusCode: 400 });
    const stranger = await failureOf(
      auth.api.createInvitation({ body: { ...body, role: "member", folderIds: foreign.id }, headers: owner.headers }),
    );
    expect(stranger).toMatchObject({ statusCode: 400 });
  });
});
