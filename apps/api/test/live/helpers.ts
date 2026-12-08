import { liveSettings } from "@server/live/settings";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterEach, beforeEach } from "vitest";

import { asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";

import { generateStreamKey } from "@server/live/stream-key";
import { generateId } from "@vidcastx/database/utils/id";

const DEFAULT_SETTINGS = { ...liveSettings };

/** Turn live on for each test (it is off by default) and restore the settings after. */
export function useLiveEnabled(): void {
  beforeEach(() => {
    liveSettings.enabled = true;
    liveSettings.maxStreamsPerOrg = DEFAULT_SETTINGS.maxStreamsPerOrg;
    setWebhookEnqueuer(() => Promise.resolve());
  });
  afterEach(() => {
    Object.assign(liveSettings, DEFAULT_SETTINGS);
  });
}

/** Subscribe the org to every event, so each one leaves a delivery row behind. */
export async function subscribeToEverything(orgId: string): Promise<string> {
  const [endpoint] = await db
    .insert(webhooks)
    .values({ orgId, url: "https://93.184.216.34/hooks", secret: "whsec_test" })
    .returning({ id: webhooks.id });
  if (!endpoint) throw new Error("failed to insert webhook fixture");
  return endpoint.id;
}

/** The events delivered to an endpoint, oldest first. */
export async function eventsSentTo(endpointId: string) {
  const rows = await db
    .select({ type: webhookDeliveries.eventType, payload: webhookDeliveries.payload })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.endpointId, endpointId))
    .orderBy(asc(webhookDeliveries.createdAt));
  return rows;
}

/** Insert a live stream directly (test setup only). */
export async function insertLiveStream(
  orgId: string,
  overrides: Partial<typeof liveStreams.$inferInsert> = {},
): Promise<typeof liveStreams.$inferSelect> {
  const id = overrides.id ?? generateId("ls");
  const { hash } = generateStreamKey(id);
  const [row] = await db
    .insert(liveStreams)
    .values({ id, orgId, name: "Fixture stream", streamKeyHash: hash, ...overrides })
    .returning();
  if (!row) throw new Error("failed to insert live stream fixture");
  return row;
}
