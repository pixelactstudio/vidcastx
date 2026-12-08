import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Worker } from "bullmq";
import { afterEach, describe, expect, it } from "vitest";

import { fileRedisConnection } from "@vidcastx/testing/redis";

import { startHealthServer } from "@vidcastx/worker-kit/health";

// The Redis database the integration file setup claimed for this file.
const TEST_REDIS = fileRedisConnection();

const servers: Server[] = [];
const workers: Worker[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  await Promise.all(workers.splice(0).map((worker) => worker.close(true)));
});

/** The shared health endpoint (`@vidcastx/worker-kit/health`, tested there) in front of the transcoder's worker. */
async function listen(worker: { isRunning: () => boolean }): Promise<string> {
  const server = await startHealthServer(worker, 0);
  servers.push(server);
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
}

describe("health endpoint with a real BullMQ worker", () => {
  it("reports running, then stopped after close", async () => {
    const worker = new Worker(`health-test-${randomUUID()}`, () => Promise.resolve(), {
      connection: TEST_REDIS,
    });
    workers.push(worker);
    await worker.waitUntilReady();
    const base = await listen(worker);

    expect((await fetch(`${base}/health`)).status).toBe(200);

    await worker.close();

    expect((await fetch(`${base}/health`)).status).toBe(503);
  });
});
