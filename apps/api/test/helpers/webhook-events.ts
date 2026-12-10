import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { beforeEach } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";

/** Record deliveries without queueing them on BullMQ, for every test of the file. */
export function useRecordedWebhooks(): void {
  beforeEach(() => {
    setWebhookEnqueuer(() => Promise.resolve());
  });
}

/** Subscribe a (never called) endpoint to every event of `orgId`; returns its id. */
export async function addWebhookEndpoint(orgId: string): Promise<string> {
  const [endpoint] = await db
    .insert(webhooks)
    .values({ id: generateId("wh"), orgId, url: "https://93.184.216.34/hook", secret: "whsec_test" })
    .returning({ id: webhooks.id });
  if (!endpoint) throw new Error("failed to insert webhook fixture");
  return endpoint.id;
}

/** The event types delivered to an endpoint, oldest first. */
export async function deliveredEventTypes(endpointId: string): Promise<string[]> {
  const rows = await db
    .select({ eventType: webhookDeliveries.eventType })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.endpointId, endpointId))
    .orderBy(webhookDeliveries.createdAt);
  return rows.map((row) => row.eventType);
}
