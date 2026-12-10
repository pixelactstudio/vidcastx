import type { Mailer } from "@vidcastx/auth/email";

import { createMailer, resolveEmailSettings } from "@vidcastx/auth/email";
import { and, eq, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, user } from "@vidcastx/database/schema/auth-schema";
import { webhooks } from "@vidcastx/database/schema/webhook-schema";

import { env } from "../env";
import { webhookSettings } from "./settings";

const DAY_MS = 24 * 60 * 60 * 1000;

let mailer: Mailer | null = null;

function healthMailer(): Mailer {
  if (!mailer) {
    const settings = resolveEmailSettings(env);
    mailer = createMailer({ smtp: settings.smtp, from: settings.from, logMessageBodies: false });
  }
  return mailer;
}

/** Replace the mailer (tests). */
export function setWebhookHealthMailer(next: Mailer): void {
  mailer = next;
}

async function managerEmails(orgId: string): Promise<string[]> {
  const rows = await db
    .select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), inArray(member.role, ["owner", "admin"])));
  return rows.map((row) => row.email);
}

/** Tell the organization's owners and admins; a mail that cannot be sent is logged, never thrown. */
async function notifyManagers(orgId: string, subject: string, text: string): Promise<void> {
  const recipients = await managerEmails(orgId);
  const html = `<p>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("\n", "<br>")}</p>`;
  const results = await Promise.allSettled(
    recipients.map(async (to) => healthMailer().send({ to, subject, text, html })),
  );
  for (const result of results) {
    if (result.status === "rejected")
      console.error("[webhooks] Could not email an endpoint health notice", result.reason);
  }
}

/** A delivery got a 2xx: the endpoint is healthy again. */
export async function recordEndpointSuccess(endpointId: string): Promise<void> {
  await db
    .update(webhooks)
    .set({ consecutiveFailures: 0, failingSince: null })
    .where(
      and(
        eq(webhooks.id, endpointId),
        sql`(${webhooks.consecutiveFailures} > 0 OR ${webhooks.failingSince} IS NOT NULL)`,
      ),
    );
}

/**
 * A delivery failed for good (AI-10). Counts the failure; on the first one
 * of a run, emails the owners and admins; once the run has lasted
 * `WEBHOOK_AUTO_DISABLE_DAYS`, turns the endpoint off and says so.
 */
export async function recordEndpointFailure(endpointId: string, now: Date = new Date()): Promise<void> {
  const [before] = await db
    .select({ failingSince: webhooks.failingSince })
    .from(webhooks)
    .where(eq(webhooks.id, endpointId));
  if (!before) return;
  const [endpoint] = await db
    .update(webhooks)
    .set({
      consecutiveFailures: sql`${webhooks.consecutiveFailures} + 1`,
      failingSince: sql`coalesce(${webhooks.failingSince}, ${now.toISOString()}::timestamp)`,
    })
    .where(eq(webhooks.id, endpointId))
    .returning({
      orgId: webhooks.orgId,
      url: webhooks.url,
      failingSince: webhooks.failingSince,
      enabled: webhooks.enabled,
    });
  if (!endpoint?.failingSince) return;

  if (before.failingSince === null) {
    await notifyManagers(
      endpoint.orgId,
      "A webhook endpoint is failing",
      `Deliveries to ${endpoint.url} failed after every retry. Vidcastx keeps sending new events; ` +
        (webhookSettings.autoDisableDays > 0
          ? `if it keeps failing for ${String(webhookSettings.autoDisableDays)} days, the endpoint will be turned off.`
          : "check the delivery log in the dashboard."),
    );
  }

  const days = webhookSettings.autoDisableDays;
  if (days === 0 || now.getTime() - endpoint.failingSince.getTime() < days * DAY_MS) return;
  const reason = `Turned off after ${String(days)} days of failing deliveries`;
  const disabled = await db
    .update(webhooks)
    .set({ enabled: false, disabledReason: reason })
    .where(and(eq(webhooks.id, endpointId), eq(webhooks.enabled, true), isNull(webhooks.disabledReason)))
    .returning({ id: webhooks.id });
  if (disabled.length === 0) return;
  await notifyManagers(
    endpoint.orgId,
    "A webhook endpoint was turned off",
    `${reason}: ${endpoint.url}. Fix the receiver, turn the endpoint back on and resend the failed deliveries from the dashboard.`,
  );
}
