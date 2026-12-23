import { auth } from "@server/auth/server";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { memberFolderAccess } from "@vidcastx/database/schema/folder-access-schema";
import { generateId } from "@vidcastx/database/utils/id";

export type TestRole = "owner" | "admin" | "member" | "viewer";

export interface TestSession {
  userId: string;
  orgId: string;
  role: TestRole;
  /** Pass as `{ headers }` to treaty calls or spread into a Request. */
  headers: { cookie: string };
}

const PASSWORD = "correct-horse-battery";

export async function createOrganization(name = "Test Org"): Promise<string> {
  const id = generateId("org");
  await db.insert(organization).values({ id, name, slug: id.toLowerCase(), createdAt: new Date() });
  return id;
}

async function signUpVerifiedUser(email: string): Promise<string> {
  const { user: created } = await auth.api.signUpEmail({ body: { name: "Test User", email, password: PASSWORD } });
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, created.id));
  return created.id;
}

async function signIn(email: string): Promise<{ cookie: string }> {
  const { headers } = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!cookie) throw new Error("sign-in did not set a session cookie");
  return { cookie };
}

/**
 * Create a verified user who belongs to `orgId` (a fresh org by default)
 * with `role`, signed in through Better-Auth. The session's active org is
 * that org.
 */
export async function createSession(
  options: { role?: TestRole; orgId?: string; email?: string } = {},
): Promise<TestSession> {
  const role = options.role ?? "owner";
  const orgId = options.orgId ?? (await createOrganization());
  const email = options.email ?? `${generateId("u").toLowerCase()}@test.vidcastx.dev`;
  const userId = await signUpVerifiedUser(email);
  await db.insert(member).values({ id: generateId("mem"), organizationId: orgId, userId, role, createdAt: new Date() });
  const headers = await signIn(email);
  return { userId, orgId, role, headers };
}

/** A signed-in member (or viewer) of `orgId` who is limited to `folderIds`. */
export async function createLimitedSession(
  orgId: string,
  folderIds: string[],
  role: "member" | "viewer" = "member",
): Promise<TestSession> {
  const session = await createSession({ role, orgId });
  await db.update(member).set({ folderRestricted: true }).where(eq(member.userId, session.userId));
  if (folderIds.length > 0) {
    await db
      .insert(memberFolderAccess)
      .values(folderIds.map((folderId) => ({ orgId, userId: session.userId, folderId })));
  }
  return session;
}

/** A signed-in user who belongs to no organization. */
export async function createSessionWithoutOrg(
  email = `${generateId("u").toLowerCase()}@test.vidcastx.dev`,
): Promise<{ userId: string; headers: { cookie: string } }> {
  const userId = await signUpVerifiedUser(email);
  return { userId, headers: await signIn(email) };
}
