import { app } from "@server/app";
import { createHealthController } from "@server/modules/health";
import { queuesStatus } from "@server/modules/health/status";
import { buildOpenApiDocument } from "@server/openapi/document";
import { Elysia } from "elysia";
import { describe, expect, it, vi } from "vitest";

function get(server: { handle: (request: Request) => Response | Promise<Response> }, path: string) {
  return server.handle(new Request(`http://localhost${path}`));
}

const up = () => Promise.resolve();
const failing = () => Promise.reject(new Error("must not be called"));

function serverWith(checks: {
  postgres: () => Promise<unknown>;
  redis: () => Promise<unknown>;
  storage?: () => Promise<unknown>;
}) {
  return new Elysia().use(createHealthController({ storage: up, ...checks }));
}

describe("GET /health", () => {
  it("answers 200 without touching any dependency", async () => {
    const server = new Elysia().use(createHealthController({ postgres: failing, redis: failing, storage: failing }));

    const res = await get(server, "/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", version: "dev", revision: null, maintenance: "off" });
  });

  it("is served by the real app", async () => {
    expect((await get(app, "/health")).status).toBe(200);
  });
});

describe("GET /ready against the real Postgres and Redis", () => {
  it("reports both dependencies up", async () => {
    const res = await get(app, "/ready");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", checks: { postgres: "up", redis: "up", storage: "up" } });
  });
});

describe("GET /ready with a dependency down", () => {
  it("answers 503 and names the failing dependency, without leaking the error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = serverWith({
      postgres: up,
      redis: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:6379")),
    });

    const res = await get(server, "/ready");
    const body = await res.text();

    expect(res.status).toBe(503);
    expect(JSON.parse(body)).toEqual({
      status: "unavailable",
      checks: { postgres: "up", redis: "down", storage: "up" },
    });
    expect(body).not.toContain("10.0.0.5");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("answers 503 when Postgres is down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = serverWith({ postgres: () => Promise.reject(new Error("down")), redis: up });

    const res = await get(server, "/ready");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: "unavailable",
      checks: { postgres: "down", redis: "up", storage: "up" },
    });
    error.mockRestore();
  });

  it("treats a check that never answers as down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = new Elysia().use(
      createHealthController(
        { postgres: up, redis: () => new Promise(() => undefined), storage: up },
        { timeoutMs: 20 },
      ),
    );

    const res = await get(server, "/ready");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: "unavailable",
      checks: { postgres: "up", redis: "down", storage: "up" },
    });
    error.mockRestore();
  });
});

describe("GET /ready with object storage down (API-31)", () => {
  it("answers 503 when the bucket does not answer", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = serverWith({ postgres: up, redis: up, storage: () => Promise.reject(new Error("AccessDenied")) });

    const res = await get(server, "/ready");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: "unavailable",
      checks: { postgres: "up", redis: "up", storage: "down" },
    });
    error.mockRestore();
  });
});

describe("GET /version (OPS-32)", () => {
  it("reports the release and the commit", async () => {
    const res = await get(app, "/version");
    expect(await res.json()).toEqual({ version: "dev", revision: null });
  });
});

function queues() {
  return Promise.resolve({
    "video-transcode": { waiting: 3, active: 1, delayed: 0, failed: 2, workers: 1 },
    live: null,
  });
}

describe("GET /status (OPS-32)", () => {
  const server = new Elysia().use(
    createHealthController(
      { postgres: failing, redis: failing, storage: failing },
      { statusToken: "s".repeat(32), queues },
    ),
  );

  it("reports queue depth, failed jobs and workers with the token", async () => {
    const res = await server.handle(
      new Request("http://localhost/status", { headers: { authorization: `Bearer ${"s".repeat(32)}` } }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      version: "dev",
      maintenance: "off",
      queues: { "video-transcode": { waiting: 3, failed: 2, workers: 1 }, live: null },
    });
  });

  it("answers 404 without the right token, and when no token is set", async () => {
    const wrong = await server.handle(
      new Request("http://localhost/status", { headers: { authorization: "Bearer nope" } }),
    );
    expect(wrong.status).toBe(404);
    expect((await get(app, "/status")).status).toBe(404);
  });

  it("counts the real queues", async () => {
    const counts = await queuesStatus();
    const transcode = counts["video-transcode"];
    expect(typeof transcode?.waiting).toBe("number");
    expect(typeof transcode?.workers).toBe("number");
  });
});

describe("public OpenAPI document", () => {
  it("does not list the health endpoints", async () => {
    const doc = await buildOpenApiDocument();
    expect(
      Object.keys(doc.paths).filter((path) => ["/health", "/ready", "/version", "/status"].includes(path)),
    ).toEqual([]);
  });
});
