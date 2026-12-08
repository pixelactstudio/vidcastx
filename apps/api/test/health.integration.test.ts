import { app } from "@server/app";
import { createHealthController } from "@server/modules/health";
import { buildOpenApiDocument } from "@server/openapi/document";
import { Elysia } from "elysia";
import { describe, expect, it, vi } from "vitest";

function get(server: { handle: (request: Request) => Response | Promise<Response> }, path: string) {
  return server.handle(new Request(`http://localhost${path}`));
}

const up = () => Promise.resolve();
const failing = () => Promise.reject(new Error("must not be called"));

function serverWith(checks: { postgres: () => Promise<unknown>; redis: () => Promise<unknown> }) {
  return new Elysia().use(createHealthController(checks));
}

describe("GET /health", () => {
  it("answers 200 without touching any dependency", async () => {
    const server = new Elysia().use(createHealthController({ postgres: failing, redis: failing }));

    const res = await get(server, "/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("is served by the real app", async () => {
    expect((await get(app, "/health")).status).toBe(200);
  });
});

describe("GET /ready against the real Postgres and Redis", () => {
  it("reports both dependencies up", async () => {
    const res = await get(app, "/ready");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", checks: { postgres: "up", redis: "up" } });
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
    expect(JSON.parse(body)).toEqual({ status: "unavailable", checks: { postgres: "up", redis: "down" } });
    expect(body).not.toContain("10.0.0.5");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("answers 503 when Postgres is down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = serverWith({ postgres: () => Promise.reject(new Error("down")), redis: up });

    const res = await get(server, "/ready");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", checks: { postgres: "down", redis: "up" } });
    error.mockRestore();
  });

  it("treats a check that never answers as down", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = new Elysia().use(
      createHealthController({ postgres: up, redis: () => new Promise(() => undefined) }, { timeoutMs: 20 }),
    );

    const res = await get(server, "/ready");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", checks: { postgres: "up", redis: "down" } });
    error.mockRestore();
  });
});

describe("public OpenAPI document", () => {
  it("does not list the health endpoints", async () => {
    const doc = await buildOpenApiDocument();
    expect(Object.keys(doc.paths).filter((path) => path === "/health" || path === "/ready")).toEqual([]);
  });
});
