import { randomBytes } from "node:crypto";
import { webhookSettings } from "@server/webhooks/settings";
import { checkWebhookUrl } from "@server/webhooks/url-guard";

import { and, desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";

const publicColumns = {
  id: webhooks.id,
  url: webhooks.url,
  description: webhooks.description,
  enabled: webhooks.enabled,
  events: webhooks.events,
  createdAt: webhooks.createdAt,
  updatedAt: webhooks.updatedAt,
};

function generateSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

interface EndpointInput {
  url: string;
  description?: string | null;
  enabled?: boolean;
  events?: string[];
}

interface Failure {
  ok: false;
  error: string;
}

async function guardUrl(url: string): Promise<Failure | null> {
  const check = await checkWebhookUrl(url, { allowPrivate: webhookSettings.allowPrivateUrls });
  return check.ok ? null : check;
}

const byOrg = (orgId: string, id: string) => and(eq(webhooks.id, id), eq(webhooks.orgId, orgId));

export const WebhookService = {
  async create(orgId: string, input: EndpointInput) {
    const rejected = await guardUrl(input.url);
    if (rejected) return rejected;

    const secret = generateSecret();
    const [endpoint] = await db
      .insert(webhooks)
      .values({
        id: generateId("wh"),
        orgId,
        url: input.url,
        description: input.description ?? null,
        enabled: input.enabled ?? true,
        events: input.events ?? [],
        secret,
      })
      .returning(publicColumns);
    if (!endpoint) throw new Error("Insert of webhook returned no row");
    return { ok: true as const, endpoint: { ...endpoint, secret } };
  },

  async list(orgId: string) {
    return db.select(publicColumns).from(webhooks).where(eq(webhooks.orgId, orgId)).orderBy(desc(webhooks.createdAt));
  },

  async get(orgId: string, id: string) {
    const [endpoint] = await db.select(publicColumns).from(webhooks).where(byOrg(orgId, id)).limit(1);
    return endpoint ?? null;
  },

  async update(orgId: string, id: string, patch: Partial<EndpointInput>) {
    if (patch.url !== undefined) {
      const rejected = await guardUrl(patch.url);
      if (rejected) return rejected;
    }
    const [endpoint] = await db.update(webhooks).set(patch).where(byOrg(orgId, id)).returning(publicColumns);
    return endpoint ? { ok: true as const, endpoint } : null;
  },

  /** Deletes the endpoint; its delivery log cascades. */
  async remove(orgId: string, id: string): Promise<boolean> {
    const deleted = await db.delete(webhooks).where(byOrg(orgId, id)).returning({ id: webhooks.id });
    return deleted.length > 0;
  },

  async rotateSecret(orgId: string, id: string): Promise<string | null> {
    const secret = generateSecret();
    const updated = await db.update(webhooks).set({ secret }).where(byOrg(orgId, id)).returning({ id: webhooks.id });
    return updated.length > 0 ? secret : null;
  },

  async listDeliveries(endpointId: string, limit: number) {
    return db
      .select({
        id: webhookDeliveries.id,
        eventId: webhookDeliveries.eventId,
        eventType: webhookDeliveries.eventType,
        status: webhookDeliveries.status,
        attemptCount: webhookDeliveries.attemptCount,
        lastResponseCode: webhookDeliveries.lastResponseCode,
        lastError: webhookDeliveries.lastError,
        nextAttemptAt: webhookDeliveries.nextAttemptAt,
        deliveredAt: webhookDeliveries.deliveredAt,
        createdAt: webhookDeliveries.createdAt,
        payload: webhookDeliveries.payload,
      })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.endpointId, endpointId))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(limit);
  },
};
