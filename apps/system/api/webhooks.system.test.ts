/** Webhooks reach a receiver on the stack's network, signed with the endpoint's secret. */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { WEBHOOK_TARGET } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";
import { signatureIsValid, waitForEvent } from "../src/lib/webhook-receiver.ts";

let tenant: Tenant;
let webhookId = "";
let secret = "";

beforeAll(async () => {
  tenant = await newTenant("webhooks");
  const created = await parseJson(
    await tenant.api.request("POST", "/api/v1/webhooks", {
      url: WEBHOOK_TARGET,
      description: "system test receiver",
      events: ["video.ready"],
    }),
    z.object({ id: z.string(), secret: z.string() }),
    "register a webhook",
  );
  webhookId = created.id;
  secret = created.secret;
});

describe("webhooks", () => {
  it("delivers video.ready with a signature that checks out against the endpoint's secret only", async () => {
    const video = await tenant.api.uploadReadyVideo({ title: "Webhook delivery" });

    const delivery = await waitForEvent("video.ready", video.id);

    expect(delivery.signature).not.toBeNull();
    expect(signatureIsValid(secret, delivery.body, delivery.signature ?? "")).toBe(true);
    expect(signatureIsValid("whsec_not-the-secret", delivery.body, delivery.signature ?? "")).toBe(false);
    expect(signatureIsValid(secret, `${delivery.body} `, delivery.signature ?? "")).toBe(false);
  });

  it("records each delivery in the endpoint's log", async () => {
    const DeliveriesSchema = z.object({
      deliveries: z.array(
        z.object({ eventType: z.string(), status: z.string(), lastResponseCode: z.number().nullable() }),
      ),
    });
    const deliveries = await waitFor("a delivered video.ready in the log", 30_000, async () => {
      const log = await parseJson(
        await tenant.api.request("GET", `/api/v1/webhooks/${webhookId}/deliveries`),
        DeliveriesSchema,
        "list deliveries",
      );
      const delivered = log.deliveries.filter((d) => d.eventType === "video.ready" && d.status === "delivered");
      return delivered.length > 0 ? delivered : null;
    });
    expect(deliveries[0]?.lastResponseCode).toBe(200);
  });

  it("sends a test event on demand", async () => {
    const test = await parseJson(
      await tenant.api.request("POST", `/api/v1/webhooks/${webhookId}/test`),
      z.object({ deliveryId: z.string() }),
      "send a test event",
    );
    expect(test.deliveryId).not.toBe("");
  });
});
