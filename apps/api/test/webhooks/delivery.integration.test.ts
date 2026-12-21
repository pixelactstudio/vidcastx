import type { WebhookDeliveryJobData } from "@vidcastx/queue/types";
import type { FetchServer } from "@vidcastx/testing/http-server";
import { attemptDelivery } from "@server/webhooks/deliver";
import { sendTestEvent, setWebhookEnqueuer } from "@server/webhooks/emit";
import { webhookSettings } from "@server/webhooks/settings";
import { verifyWebhookSignature } from "@server/webhooks/signature";
import { createWebhookWorker } from "@server/webhooks/worker";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { Queue, QueueEvents } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";
import { startFetchServer } from "@vidcastx/testing/http-server";

import { useTestApp } from "../helpers/app";
import { createOrganization } from "../helpers/auth";

useTestApp();

const SECRET = "whsec_delivery_test";

interface Received {
  body: string;
  headers: Headers;
}

/** A local receiver whose responses each test scripts. */
let server: FetchServer;
let received: Received[] = [];
let respond: (call: number) => Response | Promise<Response> = () => new Response("ok");

beforeAll(async () => {
  server = await startFetchServer(async (request) => {
    received.push({ body: await request.text(), headers: request.headers });
    return respond(received.length);
  });
});
afterAll(async () => {
  await server.close();
});
beforeEach(() => {
  received = [];
  respond = () => new Response("ok");
  webhookSettings.allowPrivateUrls = true;
  setWebhookEnqueuer(() => Promise.resolve());
});
afterEach(() => {
  webhookSettings.allowPrivateUrls = false;
});

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

const hookUrl = () => `http://127.0.0.1:${String(server.port)}/hook`;

async function insertEndpoint(overrides: Partial<typeof webhooks.$inferInsert> = {}) {
  const orgId = await createOrganization();
  const [row] = await db
    .insert(webhooks)
    .values({ id: generateId("wh"), orgId, url: hookUrl(), secret: SECRET, ...overrides })
    .returning();
  if (!row) throw new Error("failed to insert webhook fixture");
  return row;
}

/** A pending `webhook.test` delivery. Tests drive the attempt themselves, so nothing is queued. */
async function pendingDelivery(overrides: Partial<typeof webhooks.$inferInsert> = {}) {
  const endpoint = await insertEndpoint(overrides);
  return { endpoint, deliveryId: await sendTestEvent(endpoint.id) };
}

async function deliveryRow(id: string) {
  const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, id));
  if (!row) throw new Error(`delivery ${id} not found`);
  return row;
}

describe("attemptDelivery", () => {
  it("POSTs the signed envelope and records success", async () => {
    const { deliveryId } = await pendingDelivery();

    const outcome = await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    expect(outcome).toBe("succeeded");

    expect(received).toHaveLength(1);
    const [request] = received;
    const header = request?.headers.get("vidcastx-signature") ?? "";
    expect(request?.headers.get("content-type")).toContain("application/json");
    expect(verifyWebhookSignature({ secret: SECRET, body: request?.body ?? "", header })).toBe(true);
    const body = JSON.parse(request?.body ?? "{}") as Record<string, unknown>;
    expect(body).toMatchObject({ type: "webhook.test", data: { message: expect.any(String) as string } });
    expect(Object.keys(body).toSorted()).toEqual(["createdAt", "data", "id", "type"]);

    const row = await deliveryRow(deliveryId);
    expect(row.durationMs).toEqual(expect.any(Number));
    expect(row.status).toBe("succeeded");
    expect(row.attemptCount).toBe(1);
    expect(row.lastResponseCode).toBe(200);
    expect(row.deliveredAt).not.toBeNull();
    expect(row.nextAttemptAt).toBeNull();
  });

  it("records a non-2xx response and schedules a retry", async () => {
    respond = () => new Response("nope", { status: 500 });
    const { deliveryId } = await pendingDelivery();
    const before = Date.now();

    const outcome = await attemptDelivery(deliveryId, { attempt: 2, maxAttempts: 8, baseDelayMs: 1000 });
    expect(outcome).toBe("retry");

    const row = await deliveryRow(deliveryId);
    expect(row.status).toBe("pending");
    expect(row.attemptCount).toBe(2);
    expect(row.lastResponseCode).toBe(500);
    expect(row.lastError).toContain("500");
    // Second failure waits base * 2.
    expect(row.nextAttemptAt?.getTime() ?? 0).toBeGreaterThanOrEqual(before + 2000 - 1000);
    expect(row.deliveredAt).toBeNull();
  });

  it("marks the delivery failed after the last attempt", async () => {
    respond = () => new Response("nope", { status: 503 });
    const { deliveryId } = await pendingDelivery();

    expect(await attemptDelivery(deliveryId, { attempt: 8, maxAttempts: 8 })).toBe("failed");
    const row = await deliveryRow(deliveryId);
    expect(row.status).toBe("failed");
    expect(row.nextAttemptAt).toBeNull();
  });

  it("treats a redirect as a failure instead of following it", async () => {
    respond = () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } });
    const { deliveryId } = await pendingDelivery();

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("retry");
    expect(received).toHaveLength(1);
    expect((await deliveryRow(deliveryId)).lastResponseCode).toBe(302);
  });

  it("records a connection error with a truncated message", async () => {
    const { deliveryId } = await pendingDelivery({ url: "http://127.0.0.1:1/unreachable" });

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("retry");
    const row = await deliveryRow(deliveryId);
    expect(row.lastResponseCode).toBeNull();
    expect(row.lastError).toBeTypeOf("string");
    expect(row.lastError?.length ?? 0).toBeLessThanOrEqual(500);
  });

  it("re-checks the URL against the SSRF guard at delivery time", async () => {
    const { deliveryId } = await pendingDelivery();
    webhookSettings.allowPrivateUrls = false;

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("failed");
    expect(received).toHaveLength(0);
    const row = await deliveryRow(deliveryId);
    expect(row.status).toBe("failed");
    expect(row.lastError).toContain("private");
  });

  it("does not send to a disabled endpoint", async () => {
    const { deliveryId } = await pendingDelivery({ enabled: false });

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("failed");
    expect(received).toHaveLength(0);
    expect((await deliveryRow(deliveryId)).lastError).toContain("disabled");
  });

  it("resolves the host once and connects to the address it validated (no DNS rebinding window)", async () => {
    webhookSettings.allowPrivateUrls = false;
    const { endpoint, deliveryId } = await pendingDelivery();
    await db
      .update(webhooks)
      .set({ url: "https://hooks.example.com:8443/hook?x=1" })
      .where(eq(webhooks.id, endpoint.id));

    const lookups: string[] = [];
    const requests: { url: string; host: string | null; serverName: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((input: string | URL | Request, init?: RequestInit & { tls?: { serverName?: string } }) => {
      requests.push({
        url: urlOf(input),
        host: new Headers(init?.headers).get("host"),
        serverName: init?.tls?.serverName,
      });
      return Promise.resolve(new Response(null, { status: 204 }));
    }) as typeof fetch;
    try {
      const outcome = await attemptDelivery(
        deliveryId,
        { attempt: 1, maxAttempts: 8 },
        {
          resolve: (hostname) => {
            lookups.push(hostname);
            // A rebinding attacker answers differently the second time.
            return Promise.resolve(lookups.length === 1 ? ["93.184.216.34"] : ["127.0.0.1"]);
          },
        },
      );
      expect(outcome).toBe("succeeded");
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(lookups).toEqual(["hooks.example.com"]);
    expect(requests).toEqual([
      { url: "https://93.184.216.34:8443/hook?x=1", host: "hooks.example.com:8443", serverName: "hooks.example.com" },
    ]);
  });

  it("tries the next validated address when the first one does not connect", async () => {
    webhookSettings.allowPrivateUrls = false;
    const { endpoint, deliveryId } = await pendingDelivery();
    await db.update(webhooks).set({ url: "http://hooks.example.com/hook" }).where(eq(webhooks.id, endpoint.id));

    const urls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((input: string | URL | Request) => {
      urls.push(urlOf(input));
      return urls.length === 1
        ? Promise.reject(new Error("connect ECONNREFUSED"))
        : Promise.resolve(new Response(null, { status: 200 }));
    }) as typeof fetch;
    try {
      const outcome = await attemptDelivery(
        deliveryId,
        { attempt: 1, maxAttempts: 8 },
        { resolve: () => Promise.resolve(["2606:2800:220:1::1", "93.184.216.34"]) },
      );
      expect(outcome).toBe("succeeded");
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(urls).toEqual(["http://[2606:2800:220:1::1]/hook", "http://93.184.216.34/hook"]);
  });

  it("gives up on a delivery whose organization was soft-deleted after it was queued", async () => {
    const { endpoint, deliveryId } = await pendingDelivery();
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, endpoint.orgId));

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("failed");
    expect(received).toHaveLength(0);
    expect((await deliveryRow(deliveryId)).lastError).toContain("Organization was deleted");
  });

  it("skips deliveries that no longer exist or are already settled", async () => {
    expect(await attemptDelivery("whd_missing", { attempt: 1, maxAttempts: 8 })).toBe("skipped");

    const { deliveryId } = await pendingDelivery();
    await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    expect(await attemptDelivery(deliveryId, { attempt: 2, maxAttempts: 8 })).toBe("skipped");
    expect(received).toHaveLength(1);
  });
});

describe("webhook worker (BullMQ)", () => {
  const queueName = `webhook-delivery-test-${generateId()}`;
  let queue: Queue<WebhookDeliveryJobData>;
  let events: QueueEvents;
  let worker: ReturnType<typeof createWebhookWorker>;

  beforeAll(async () => {
    queue = new Queue<WebhookDeliveryJobData>(queueName, { connection: redis });
    events = new QueueEvents(queueName, { connection: redis.duplicate() });
    worker = createWebhookWorker({ queueName });
    await Promise.all([events.waitUntilReady(), worker.waitUntilReady()]);
  });
  afterAll(async () => {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it("retries a failed delivery until the receiver accepts it", async () => {
    respond = (call) => new Response(call === 1 ? "down" : "ok", { status: call === 1 ? 500 : 200 });
    const { deliveryId } = await pendingDelivery();

    const job = await queue.add(
      "deliver",
      { deliveryId },
      { jobId: deliveryId, attempts: 3, backoff: { type: "exponential", delay: 10 } },
    );
    await job.waitUntilFinished(events, 10_000);

    expect(received).toHaveLength(2);
    const row = await deliveryRow(deliveryId);
    expect(row.status).toBe("succeeded");
    expect(row.attemptCount).toBe(2);
    expect(row.lastResponseCode).toBe(200);
  });

  it("gives up after the configured attempts", async () => {
    respond = () => new Response("down", { status: 500 });
    const { deliveryId } = await pendingDelivery();

    const job = await queue.add(
      "deliver",
      { deliveryId },
      { jobId: deliveryId, attempts: 2, backoff: { type: "exponential", delay: 10 } },
    );
    const finished = await job.waitUntilFinished(events, 10_000).then(
      () => "completed",
      (error: unknown) => error,
    );
    expect(finished).toBeInstanceOf(Error);

    expect(received).toHaveLength(2);
    const row = await deliveryRow(deliveryId);
    expect(row.status).toBe("failed");
    expect(row.attemptCount).toBe(2);
  });
});
