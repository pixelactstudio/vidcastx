import { applyRetention, DEFAULT_RETENTION } from "@server/modules/internal/retention";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { daysAgo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createOrganization } from "./helpers/auth";

useTestApp();

async function delivery(endpointId: string, status: "pending" | "succeeded" | "failed", createdAt: Date) {
  const eventId = generateId("evt");
  await db.insert(webhookDeliveries).values({
    endpointId,
    eventId,
    eventType: "video.ready",
    payload: { id: eventId },
    status,
    createdAt,
  });
}

describe("retention (AI-03, DATA-17)", () => {
  it("prunes settled webhook deliveries older than the window and keeps pending ones", async () => {
    const orgId = await createOrganization();
    const [endpoint] = await db
      .insert(webhooks)
      .values({ id: generateId("wh"), orgId, url: "https://93.184.216.34/hook", secret: "whsec_x" })
      .returning({ id: webhooks.id });
    if (!endpoint) throw new Error("webhook fixture not inserted");
    await delivery(endpoint.id, "succeeded", daysAgo(40));
    await delivery(endpoint.id, "failed", daysAgo(40));
    await delivery(endpoint.id, "pending", daysAgo(40));
    await delivery(endpoint.id, "succeeded", daysAgo(2));

    const pruned = await applyRetention(new Date(), { ...DEFAULT_RETENTION, webhookDeliveryDays: 30 });
    expect(pruned.webhookDeliveries).toBe(2);

    const left = await db
      .select({ status: webhookDeliveries.status })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.endpointId, endpoint.id));
    expect(left.map((row) => row.status).toSorted()).toEqual(["pending", "succeeded"]);
  });

  it("prunes audit events older than the window (MKT-15)", async () => {
    const orgId = await createOrganization();
    const event = {
      orgId,
      actorType: "system" as const,
      actorLabel: "Vidcastx",
      action: "member.joined",
      targetType: "member",
    };
    await db.insert(auditEvents).values([
      { ...event, createdAt: daysAgo(400) },
      { ...event, createdAt: daysAgo(10) },
    ]);

    const pruned = await applyRetention(new Date(), { ...DEFAULT_RETENTION, auditEventDays: 365 });
    expect(pruned.auditEvents).toBe(1);
    expect(await db.select({ id: auditEvents.id }).from(auditEvents)).toHaveLength(1);
  });
});
