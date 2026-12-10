import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user as userTable } from "@vidcastx/database/schema/auth-schema";

import type { AuditActor, AuditEventInput } from "./audit";
import { personLabel, recordAuditEvent } from "./audit";

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(fields: Fields | undefined, key: string): string | null {
  const value = fields?.[key];
  return typeof value === "string" ? value : null;
}

function nested(fields: Fields | undefined, key: string): Fields | undefined {
  const value = fields?.[key];
  return isFields(value) ? value : undefined;
}

/** The previous role of a member whose role is being changed, kept between Better Auth's role hook and the audit hook. */
const previousRoles = new Map<string, string>();

/** Called from the organization plugin's `afterUpdateMemberRole`, which knows the old role. */
export function rememberPreviousRole(memberId: string, role: string): void {
  previousRoles.set(memberId, role);
}

function takePreviousRole(memberId: string): string | null {
  const role = previousRoles.get(memberId) ?? null;
  previousRoles.delete(memberId);
  return role;
}

async function userLabel(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [row] = await db
    .select({ name: userTable.name, email: userTable.email })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return row ? personLabel(row) : null;
}

/** What one Better Auth organization route changed, read from its body and its answer; null when nothing to record. */
type Describe = (
  body: Fields | undefined,
  returned: Fields,
) => Promise<Omit<AuditEventInput, "actor" | "ipAddress"> | null>;

const memberEvent =
  (action: string): Describe =>
  async (_body, returned) => {
    const member = nested(returned, "member") ?? returned;
    const orgId = text(member, "organizationId");
    if (!orgId) return null;
    return {
      orgId,
      action,
      targetType: "member",
      targetId: text(member, "id"),
      targetLabel: await userLabel(text(member, "userId")),
      details: { role: text(member, "role") },
    };
  };

const invitationEvent =
  (action: string): Describe =>
  (_body, returned) => {
    const orgId = text(returned, "organizationId");
    if (!orgId) return Promise.resolve(null);
    return Promise.resolve({
      orgId,
      action,
      targetType: "invitation",
      targetId: text(returned, "id"),
      targetLabel: text(returned, "email"),
      details: { role: text(returned, "role") },
    });
  };

const DESCRIBERS: Record<string, Describe> = {
  "/organization/create": (_body, returned) => {
    const orgId = text(returned, "id");
    return Promise.resolve(
      orgId
        ? {
            orgId,
            action: "organization.created",
            targetType: "organization",
            targetId: orgId,
            targetLabel: text(returned, "name"),
          }
        : null,
    );
  },
  "/organization/update": (body, returned) => {
    const orgId = text(returned, "id");
    if (!orgId) return Promise.resolve(null);
    const changed = Object.keys(nested(body, "data") ?? {}).toSorted();
    return Promise.resolve({
      orgId,
      action: "organization.updated",
      targetType: "organization",
      targetId: orgId,
      targetLabel: text(returned, "name"),
      details: { changed: changed.join(",") },
    });
  },
  "/organization/invite-member": invitationEvent("invitation.created"),
  "/organization/cancel-invitation": invitationEvent("invitation.canceled"),
  "/organization/accept-invitation": memberEvent("member.joined"),
  "/organization/remove-member": memberEvent("member.removed"),
  "/organization/leave": memberEvent("member.left"),
  "/organization/update-member-role": async (_body, returned) => {
    const orgId = text(returned, "organizationId");
    const memberId = text(returned, "id");
    if (!orgId || !memberId) return null;
    return {
      orgId,
      action: "member.role_changed",
      targetType: "member",
      targetId: memberId,
      targetLabel: await userLabel(text(returned, "userId")),
      details: { from: takePreviousRole(memberId), to: text(returned, "role") },
    };
  },
};

/**
 * Records what people change through Better Auth's organization routes
 * (members, invitations, the organization itself) in the audit log, with
 * the signed-in user as the actor. Refused requests record nothing.
 */
export function auditPlugin(clientIpHeader: string | undefined) {
  return {
    id: "vidcastx-audit",
    hooks: {
      after: [
        {
          matcher: (context) => context.path !== undefined && context.path in DESCRIBERS,
          handler: createAuthMiddleware(async (ctx) => {
            const returned: unknown = ctx.context.returned;
            const describe = DESCRIBERS[ctx.path];
            if (!describe || isAPIError(returned) || !isFields(returned)) return;
            const body: unknown = ctx.body;
            const event = await describe(isFields(body) ? body : undefined, returned);
            if (!event) return;
            const session = await getSessionFromCtx(ctx);
            const actor: AuditActor = session
              ? { type: "user", userId: session.user.id, label: personLabel(session.user) }
              : { type: "system", label: "Vidcastx" };
            const ipAddress = clientIpHeader ? (ctx.headers?.get(clientIpHeader) ?? null) : null;
            await recordAuditEvent({ ...event, actor, ipAddress });
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
