import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Worker } from "bullmq";
import { afterEach, describe, expect, it } from "vitest";

import { fileRedisConnection } from "@vidcastx/testing/redis";

import { startHealthServer } from "./health";

// The Redis database the integration file setup claimed for this file.
const TEST_REDIS = fileRedisConnection();

const servers: Server[] = [];
const workers: Worker[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  await Promise.all(workers.splice(0).map((worker) => worker.close(true)));
});

async function listen(worker: { isRunning: () => boolean }): Promise<string> {
  const server = await startHealthServer(worker, 0);
  servers.push(server);
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
}

describe("health endpoint", () => {
  it("answers 200 while the worker is running", async () => {
    const base = await listen({ isRunning: () => true });

    const res = await fetch(`${base}/health`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", worker: "running" });
  });

  it("answers 503 once the worker has stopped", async () => {
    const base = await listen({ isRunning: () => false });

    const res = await fetch(`${base}/health`);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", worker: "stopped" });
  });

  it("follows the worker as its state changes", async () => {
    let running = true;
    const base = await listen({ isRunning: () => running });

    expect((await fetch(`${base}/health`)).status).toBe(200);
    running = false;
    expect((await fetch(`${base}/health`)).status).toBe(503);
  });

  it("only serves GET /health", async () => {
    const base = await listen({ isRunning: () => true });

    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/metrics`)).status).toBe(404);
    const post = await fetch(`${base}/health`, { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
  });

  it("answers HEAD without a body", async () => {
    const base = await listen({ isRunning: () => true });

    const res = await fetch(`${base}/health`, { method: "HEAD" });

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });

  it("treats a worker whose check throws as stopped", async () => {
    const base = await listen({
      isRunning: () => {
        throw new Error("boom");
      },
    });

    expect((await fetch(`${base}/health`)).status).toBe(503);
  });
});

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
