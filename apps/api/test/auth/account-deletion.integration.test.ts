import { auth } from "@server/auth/server";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { resetDatabase } from "@vidcastx/testing/fixtures";

import { createOrganization } from "../helpers/auth";

const PASSWORD = "correct-horse-battery";

beforeEach(async () => {
  await resetDatabase();
});

async function signIn(email: string): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  return new Headers({
    cookie: headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
}

async function userWithRole(orgId: string, role: "owner" | "admin" | "member") {
  const email = `${generateId("u").toLowerCase()}@test.vidcastx.dev`;
  const { user: created } = await auth.api.signUpEmail({ body: { name: "Test", email, password: PASSWORD } });
  await db
    .insert(member)
    .values({ id: generateId("mem"), organizationId: orgId, userId: created.id, role, createdAt: new Date() });
  return { userId: created.id, email, headers: await signIn(email) };
}

/** Better-Auth answers a scheduled deletion with an "OK" APIError; a refusal with another status. */
async function requestDeletion(headers: Headers): Promise<unknown> {
  return auth.api.deleteUser({ headers, body: { password: PASSWORD } }).catch((error: unknown) => error);
}

async function deletedAtOf(userId: string): Promise<Date | null> {
  const [row] = await db.select({ deletedAt: user.deletedAt }).from(user).where(eq(user.id, userId));
  return row?.deletedAt ?? null;
}

describe("account deletion", () => {
  it("is refused while the user is the only owner of an organization", async () => {
    const orgId = await createOrganization("Acme");
    const owner = await userWithRole(orgId, "owner");
    await userWithRole(orgId, "admin");

    const outcome = await requestDeletion(owner.headers);

    expect(outcome).toMatchObject({ statusCode: 400 });
    expect(outcome instanceof Error ? outcome.message : "").toContain("Acme");
    expect(await deletedAtOf(owner.userId)).toBeNull();
  });

  it("goes ahead when another owner remains", async () => {
    const orgId = await createOrganization();
    const owner = await userWithRole(orgId, "owner");
    await userWithRole(orgId, "owner");

    const outcome = await requestDeletion(owner.headers);

    expect(outcome).toMatchObject({ statusCode: 200 });
    expect(await deletedAtOf(owner.userId)).not.toBeNull();
  });

  it("does not count an owner whose own account is being deleted", async () => {
    const orgId = await createOrganization();
    const owner = await userWithRole(orgId, "owner");
    const leaving = await userWithRole(orgId, "owner");
    await db.update(user).set({ deletedAt: new Date() }).where(eq(user.id, leaving.userId));

    const outcome = await requestDeletion(owner.headers);

    expect(outcome).toMatchObject({ statusCode: 400 });
  });

  it("ignores organizations that are already being deleted", async () => {
    const orgId = await createOrganization();
    const owner = await userWithRole(orgId, "owner");
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, orgId));

    const outcome = await requestDeletion(owner.headers);

    expect(outcome).toMatchObject({ statusCode: 200 });
  });

  it("is cancelled by signing in again during the grace period", async () => {
    const orgId = await createOrganization();
    const admin = await userWithRole(orgId, "admin");
    await requestDeletion(admin.headers);
    expect(await deletedAtOf(admin.userId)).not.toBeNull();

    await signIn(admin.email);

    expect(await deletedAtOf(admin.userId)).toBeNull();
  });
});
