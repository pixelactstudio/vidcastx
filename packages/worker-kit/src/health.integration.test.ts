import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import type { ExtraRoutes, ReadinessChecks } from "./health";
import { startHealthServer } from "./health";

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

async function listen(
  worker: { isRunning: () => boolean },
  extraRoutes?: ExtraRoutes,
  checks?: ReadinessChecks,
): Promise<string> {
  const server = await startHealthServer(worker, 0, extraRoutes, checks);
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

describe("health endpoint with readiness checks (TX-33)", () => {
  it("answers 200 with every check when they all pass", async () => {
    const base = await listen({ isRunning: () => true }, undefined, () =>
      Promise.resolve({ redis: true, ffmpeg: true, scratch: true }),
    );

    const res = await fetch(`${base}/health`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "ok",
      worker: "running",
      checks: { redis: true, ffmpeg: true, scratch: true },
    });
  });

  it("answers 503 and names the failing check when Redis is gone or the disk is full", async () => {
    const base = await listen({ isRunning: () => true }, undefined, () =>
      Promise.resolve({ redis: false, ffmpeg: true, scratch: true }),
    );

    const res = await fetch(`${base}/health`);

    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ status: "unavailable", checks: { redis: false } });
  });

  it("answers 503 when the checks take too long", async () => {
    const base = await listen({ isRunning: () => true }, undefined, () => new Promise(() => undefined));

    const res = await fetch(`${base}/health`);

    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ checks: { checks: false } });
  }, 10_000);

  it("answers 503 when the checks throw", async () => {
    const base = await listen({ isRunning: () => true }, undefined, () => Promise.reject(new Error("boom")));

    expect((await fetch(`${base}/health`)).status).toBe(503);
  });
});

/** Serves one playlist, like the live worker's file routes. */
const files: ExtraRoutes = (req, res) => {
  if (req.url !== "/live/ls_1/index.m3u8") return Promise.resolve(false);
  res.writeHead(200, { "content-type": "application/vnd.apple.mpegurl" });
  res.end("#EXTM3U\n");
  return Promise.resolve(true);
};

describe("extra routes", () => {
  it("serves what the extra routes answer, next to /health", async () => {
    const base = await listen({ isRunning: () => true }, files);

    const playlist = await fetch(`${base}/live/ls_1/index.m3u8`);
    expect(playlist.status).toBe(200);
    expect(await playlist.text()).toBe("#EXTM3U\n");
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it("answers 404 for what the extra routes leave", async () => {
    const base = await listen({ isRunning: () => true }, files);

    expect((await fetch(`${base}/live/ls_2/index.m3u8`)).status).toBe(404);
  });

  it("answers 500 when an extra route fails before answering", async () => {
    const base = await listen({ isRunning: () => true }, () => Promise.reject(new Error("disk gone")));

    const res = await fetch(`${base}/live/ls_1/index.m3u8`);

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal error" });
  });
});
