import { db } from "@vidcastx/database/client";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";

/** A detail value of an audit event: small and never secret. */
export type AuditDetail = string | number | boolean | null;

/** Who made a change. */
export type AuditActor =
  | { type: "user"; userId: string; label: string }
  | { type: "instance_admin"; userId: string; label: string }
  | { type: "api_key"; apiKeyId: string; label: string }
  | { type: "system"; label: string };

/** One change to record in an organization's audit log. */
export interface AuditEventInput {
  orgId: string;
  actor: AuditActor;
  /** Dotted verb, e.g. `member.role_changed`. */
  action: string;
  targetType: string;
  targetId?: string | null | undefined;
  targetLabel?: string | null | undefined;
  details?: Record<string, AuditDetail> | undefined;
  ipAddress?: string | null | undefined;
}

/** A person as the audit log names them: `Name <email>`, or the email alone. */
export function personLabel(person: { name?: string | null | undefined; email: string }): string {
  const name = person.name?.trim();
  return name && name !== person.email ? `${name} <${person.email}>` : person.email;
}

/** The row an input becomes. Pure, so the mapping is testable without a database. */
export function auditRow(input: AuditEventInput) {
  const { actor } = input;
  return {
    orgId: input.orgId,
    actorType: actor.type,
    actorUserId: actor.type === "user" || actor.type === "instance_admin" ? actor.userId : null,
    actorApiKeyId: actor.type === "api_key" ? actor.apiKeyId : null,
    actorLabel: actor.label,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? null,
    targetLabel: input.targetLabel ?? null,
    details: input.details ?? {},
    ipAddress: input.ipAddress ?? null,
  };
}

/**
 * Append an event to the organization's audit log. The change it describes
 * has already happened, so a failed write is logged and never undoes it or
 * fails the request.
 */
export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    await db.insert(auditEvents).values(auditRow(input));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    console.error(`[audit] Could not record ${input.action} in ${input.orgId}`, error);
  }
}
