import type { AuditActor, AuditDetail } from "@vidcastx/auth/audit";
import { AUTH_CLIENT_IP_HEADER } from "@server/auth/client-ip";

import { personLabel, recordAuditEvent } from "@vidcastx/auth/audit";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { user } from "@vidcastx/database/schema/auth-schema";

/** The caller as the audit log needs it: a principal, or an instance administrator. */
export interface AuditCaller {
  userId: string | null;
  apiKeyId: string | null;
  /** An instance administrator acting from /admin, not as a member. */
  instanceAdmin?: boolean;
}

/** What changed, on what. */
export interface AuditChange {
  orgId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  targetLabel?: string | null;
  details?: Record<string, AuditDetail>;
}

/** The caller with a readable label: `Name <email>`, or the API key's name and visible prefix. */
async function actorOf(caller: AuditCaller): Promise<AuditActor> {
  if (caller.apiKeyId) {
    const [key] = await db
      .select({ name: apiKeys.name, prefix: apiKeys.prefix })
      .from(apiKeys)
      .where(eq(apiKeys.id, caller.apiKeyId))
      .limit(1);
    return { type: "api_key", apiKeyId: caller.apiKeyId, label: key ? `${key.name} (${key.prefix}…)` : "API key" };
  }
  if (caller.userId) {
    const [row] = await db
      .select({ name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, caller.userId))
      .limit(1);
    const label = row ? personLabel(row) : caller.userId;
    return caller.instanceAdmin
      ? { type: "instance_admin", userId: caller.userId, label }
      : { type: "user", userId: caller.userId, label };
  }
  return { type: "system", label: "Vidcastx" };
}

/**
 * Append a change to the organization's audit log (MKT-15). The client's
 * address is the one the API resolved for the request (`TRUST_PROXY`,
 * `TRUSTED_PROXIES`). A failed write is logged, never surfaced.
 */
export async function recordAudit(caller: AuditCaller, request: Request | null, change: AuditChange): Promise<void> {
  await recordAuditEvent({
    ...change,
    actor: await actorOf(caller),
    ipAddress: request?.headers.get(AUTH_CLIENT_IP_HEADER) ?? null,
  });
}
