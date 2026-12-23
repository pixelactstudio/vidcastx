import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { insertFolder } from "@vidcastx/testing/fixtures";

import type { TestRole } from "./helpers/auth";
import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const members = api.v1.organization.members;
type MemberListQuery = NonNullable<NonNullable<Parameters<typeof members.get>[0]>["query"]>;

async function person(orgId: string, role: TestRole, name: string) {
  const session = await createSession({ role, orgId });
  await db.update(user).set({ name }).where(eq(user.id, session.userId));
  return session;
}

describe("GET /api/v1/organization/members", () => {
  it("orders by role and name, filters, searches and pages", async () => {
    const owner = await createSession();
    await db.update(user).set({ name: "Zoe" }).where(eq(user.id, owner.userId));
    await person(owner.orgId, "viewer", "Vera");
    await person(owner.orgId, "member", "Mira");
    await person(owner.orgId, "member", "Adam");
    await createSession();
    const names = async (query: MemberListQuery) =>
      (await members.get({ query, headers: owner.headers })).data;

    expect((await names({}))?.members.map((row) => row.name)).toEqual(["Zoe", "Adam", "Mira", "Vera"]);
    expect((await names({ sort: "name" }))?.members.map((row) => row.name)).toEqual(["Adam", "Mira", "Vera", "Zoe"]);
    expect((await names({ sort: "joined", limit: 1 }))?.members.map((row) => row.name)).toEqual(["Adam"]);
    expect(await names({ role: "member", limit: 1, page: 2 })).toMatchObject({
      total: 2,
      organizationTotal: 4,
      members: [{ name: "Mira", role: "member" }],
    });
    expect((await names({ q: "mir" }))?.members.map((row) => row.name)).toEqual(["Mira"]);
    expect((await names({ q: "%" }))?.total).toBe(0);
  });

  it("shows folder limits and two-factor sign-in to owners and admins only", async () => {
    const owner = await createSession();
    const limited = await person(owner.orgId, "member", "Mira");
    const folder = await insertFolder(owner.orgId, { name: "Launch" });
    await api.v1["folder-access"]({ userId: limited.userId }).put(
      { restricted: true, folderIds: [folder.id] },
      { headers: owner.headers },
    );

    const forOwner = await members.get({ query: { role: "member" }, headers: owner.headers });
    expect(forOwner.data?.members[0]).toMatchObject({
      twoFactorEnabled: false,
      folderRestricted: true,
      folders: [{ id: folder.id, name: "Launch" }],
    });
    const forMember = await members.get({ query: { role: "member" }, headers: limited.headers });
    expect(forMember.data?.members[0]).toMatchObject({ twoFactorEnabled: null, folderRestricted: null, folders: [] });
  });
});
