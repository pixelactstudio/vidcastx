import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, user } from "@vidcastx/database/schema/auth-schema";

const ErrorResponse = t.Object({ error: t.String() });

const TwoFactorStatusResponse = t.Object({
  members: t.Array(
    t.Object({
      userId: t.String(),
      twoFactorEnabled: t.Boolean({ description: "Two-factor sign-in is on for this person's account" }),
    }),
  ),
});

/** Whether each member has turned two-factor sign-in on, for the owners and admins who may require it. */
export const memberSecurityController = new Elysia({
  prefix: "/organization/two-factor",
  name: "member-security-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function listTwoFactorStatus({ principal }) {
      const rows = await db
        .select({ userId: member.userId, enabled: user.twoFactorEnabled })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(eq(member.organizationId, principal.orgId))
        .orderBy(asc(member.createdAt));
      return { members: rows.map((row) => ({ userId: row.userId, twoFactorEnabled: row.enabled === true })) };
    },
    {
      requireManager: true,
      detail: operation("Organization", "List who uses two-factor sign-in", {
        description: "Every member of the organization and whether two-factor sign-in is on. Owners and admins only.",
      }),
      response: { 200: TwoFactorStatusResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
