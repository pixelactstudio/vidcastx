import { and, inArray, isNotNull, isNull, lt, ne, notInArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { invitation, session, verification } from "@vidcastx/database/schema/auth-schema";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { webhookDeliveries } from "@vidcastx/database/schema/webhook-schema";

import { env } from "../../env";

/** How many days each kind of row is kept once it is settled; 0 keeps it forever (DATA-17). */
export interface RetentionPolicy {
  /** Succeeded or failed webhook deliveries, from their creation. */
  webhookDeliveryDays: number;
  /** Sign-in sessions after they expired (they hold IP address and user agent). */
  sessionDays: number;
  /** Verification tokens and invitations after they expired. */
  verificationDays: number;
  /** Direct-upload records that finished (completed, cancelled, timed out, errored). */
  uploadDays: number;
  /** Live sessions after they ended. */
  liveSessionDays: number;
  /** AI job rows whose video was deleted. */
  aiJobDays: number;
  /** Audit log entries, from when they were recorded. */
  auditEventDays: number;
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  webhookDeliveryDays: 30,
  sessionDays: 30,
  verificationDays: 7,
  uploadDays: 30,
  liveSessionDays: 365,
  aiJobDays: 30,
  auditEventDays: 365,
};

/** The policy from the environment (`RETENTION_*`). */
export function retentionFromEnv(): RetentionPolicy {
  return {
    webhookDeliveryDays: env.RETENTION_WEBHOOK_DELIVERY_DAYS,
    sessionDays: env.RETENTION_SESSION_DAYS,
    verificationDays: env.RETENTION_VERIFICATION_DAYS,
    uploadDays: env.RETENTION_UPLOAD_DAYS,
    liveSessionDays: env.RETENTION_LIVE_SESSION_DAYS,
    aiJobDays: env.RETENTION_AI_JOB_DAYS,
    auditEventDays: env.RETENTION_AUDIT_EVENT_DAYS,
  };
}

/** Rows deleted per kind by one pass. */
export interface RetentionReport {
  webhookDeliveries: number;
  sessions: number;
  verifications: number;
  uploads: number;
  liveSessions: number;
  aiJobs: number;
  auditEvents: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The cutoff for a window of `days`, or null when the window is "forever". */
function cutoff(now: Date, days: number): Date | null {
  return days > 0 ? new Date(now.getTime() - days * DAY_MS) : null;
}

/** Delete with `where` when the window applies; returns how many rows went. */
async function prune(days: number, now: Date, remove: (before: Date) => Promise<{ length: number }>): Promise<number> {
  const before = cutoff(now, days);
  return before ? (await remove(before)).length : 0;
}

/** Delete every row past its window. Bounded by each table's `where`, never a whole table. */
export async function applyRetention(
  now: Date,
  policy: RetentionPolicy = retentionFromEnv(),
): Promise<RetentionReport> {
  return {
    webhookDeliveries: await prune(policy.webhookDeliveryDays, now, async (before) =>
      db
        .delete(webhookDeliveries)
        .where(and(ne(webhookDeliveries.status, "pending"), lt(webhookDeliveries.createdAt, before)))
        .returning({ id: webhookDeliveries.id }),
    ),
    sessions: await prune(policy.sessionDays, now, async (before) =>
      db.delete(session).where(lt(session.expiresAt, before)).returning({ id: session.id }),
    ),
    verifications: await prune(policy.verificationDays, now, async (before) => {
      const tokens = await db
        .delete(verification)
        .where(lt(verification.expiresAt, before))
        .returning({ id: verification.id });
      const invitations = await db
        .delete(invitation)
        .where(lt(invitation.expiresAt, before))
        .returning({ id: invitation.id });
      return [...tokens, ...invitations];
    }),
    uploads: await prune(policy.uploadDays, now, async (before) =>
      db
        .delete(uploads)
        .where(
          and(
            inArray(uploads.status, ["completed", "cancelled", "timed_out", "errored"]),
            lt(uploads.updatedAt, before),
          ),
        )
        .returning({ id: uploads.id }),
    ),
    liveSessions: await prune(policy.liveSessionDays, now, async (before) =>
      db
        .delete(liveSessions)
        .where(and(isNotNull(liveSessions.endedAt), lt(liveSessions.endedAt, before)))
        .returning({ id: liveSessions.id }),
    ),
    aiJobs: await prune(policy.aiJobDays, now, async (before) =>
      db
        .delete(aiJobs)
        .where(and(isNull(aiJobs.videoId), lt(aiJobs.updatedAt, before)))
        .returning({ id: aiJobs.id }),
    ),
    auditEvents: await prune(policy.auditEventDays, now, async (before) =>
      db
        .delete(auditEvents)
        .where(
          and(
            lt(auditEvents.createdAt, before),
            // An organization under a legal hold keeps its whole audit log (MKT-18).
            notInArray(
              auditEvents.orgId,
              db
                .select({ orgId: organizationSettings.orgId })
                .from(organizationSettings)
                .where(isNotNull(organizationSettings.legalHoldAt)),
            ),
          ),
        )
        .returning({ id: auditEvents.id }),
    ),
  };
}
