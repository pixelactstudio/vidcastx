import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const twoFactorApi = api.v1.organization["two-factor"];

describe("GET /api/v1/organization/two-factor", () => {
  it("tells owners and admins which members have two-factor on", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    await createSession();
    await db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, owner.userId));

    const { data, status } = await twoFactorApi.get({ headers: owner.headers });
    expect(status).toBe(200);
    expect(data?.members).toEqual([
      { userId: owner.userId, twoFactorEnabled: true },
      { userId: member.userId, twoFactorEnabled: false },
    ]);
  });

  it("is forbidden for members", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const { status } = await twoFactorApi.get({ headers: member.headers });
    expect(status).toBe(403);
  });
});
