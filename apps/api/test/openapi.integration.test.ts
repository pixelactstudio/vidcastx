import { spawnSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { OpenApiDocument } from "@server/openapi/document";
import { app } from "@server/app";
import { buildOpenApiDocument } from "@server/openapi/document";
import { API_TAGS } from "@server/openapi/operation";
import { beforeAll, describe, expect, it } from "vitest";

const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

let doc: OpenApiDocument;
beforeAll(async () => {
  doc = await buildOpenApiDocument();
});

/** `METHOD /api/v1/videos/{id}` for every route the app serves under /api/v1. */
function servedPublicOperations(): string[] {
  return app.routes
    .filter((route) => HTTP_METHODS.has(route.method) && route.path.startsWith("/api/v1/"))
    .map((route) => `${route.method} ${route.path.replaceAll(/:(\w+)/g, "{$1}").replace(/\/$/, "")}`);
}

function documentedOperations(): string[] {
  return Object.entries(doc.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((method) => HTTP_METHODS.has(method.toUpperCase()))
      .map((method) => `${method.toUpperCase()} ${path}`),
  );
}

function security(path: string, method: string): unknown {
  return (doc.paths[path]?.[method] as { security?: unknown } | undefined)?.security;
}

describe("OpenAPI document", () => {
  it("documents every public route", () => {
    const served = servedPublicOperations();
    expect(served.length).toBeGreaterThan(30);
    expect(documentedOperations().toSorted()).toEqual(served.toSorted());
  });

  it("documents the routes a developer starts with", () => {
    const documented = documentedOperations();
    for (const operation of [
      "POST /api/v1/videos",
      "GET /api/v1/videos/{id}",
      "POST /api/v1/videos/{id}/playback-token",
      "GET /api/v1/playback/{playbackId}",
      "POST /api/v1/playback/{playbackId}/views",
      "POST /api/v1/webhooks",
      "POST /api/v1/api-keys",
      "POST /api/v1/live-streams",
      "POST /api/v1/live-streams/{id}/reset-stream-key",
    ]) {
      expect(documented).toContain(operation);
    }
  });

  // API-22: generated clients and the reference must know every error a call can answer.
  it("documents the shared error responses on every operation", () => {
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (!HTTP_METHODS.has(method.toUpperCase()) || typeof op !== "object" || op === null) continue;
        const where = `${method.toUpperCase()} ${path}`;
        const operation = op as { security?: unknown[]; responses?: Record<string, unknown> };
        const statuses = Object.keys(operation.responses ?? {});
        expect(statuses, where).toContain("500");
        if ((operation.security?.length ?? 0) > 0) {
          expect(statuses, where).toEqual(expect.arrayContaining(["400", "401", "403", "429"]));
        }
      }
    }
    const getVideo = doc.paths["/api/v1/videos/{id}"]?.get as { responses: Record<string, unknown> } | undefined;
    expect(Object.keys(getVideo?.responses ?? {})).toEqual(expect.arrayContaining(["401", "403", "404"]));
  });

  it("leaves internal routes out", () => {
    expect(app.routes.some((route) => route.path.startsWith("/api/internal"))).toBe(true);
    expect(Object.keys(doc.paths).filter((path) => path.includes("/internal"))).toEqual([]);
    expect(JSON.stringify(doc)).not.toContain("/internal");
    expect(JSON.stringify(doc.tags)).not.toContain("Internal");
  });

  it("gives every operation a known tag, a summary and a security requirement", () => {
    const known = new Set<string>(API_TAGS.map((tag) => tag.name));
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (!HTTP_METHODS.has(method.toUpperCase()) || typeof op !== "object") continue;
        const where = `${method.toUpperCase()} ${path}`;
        const operation = op as { tags?: string[]; summary?: string; security?: unknown[] };
        expect(operation.tags?.length, `${where} tags`).toBe(1);
        expect(known.has(operation.tags?.[0] ?? ""), `${where} tag`).toBe(true);
        expect(operation.summary, `${where} summary`).toBeTruthy();
        expect(Array.isArray(operation.security), `${where} security`).toBe(true);
      }
    }
  });

  it("describes the API key and session credentials", () => {
    const schemes = doc.components?.securitySchemes;
    expect(schemes?.apiKey).toMatchObject({ type: "http", scheme: "bearer" });
    expect(schemes?.sessionCookie).toMatchObject({ type: "apiKey", in: "cookie" });
  });

  it("marks playback as public and key management as session-only", () => {
    expect(security("/api/v1/playback/{playbackId}", "get")).toEqual([]);
    expect(security("/api/v1/api-keys", "post")).toEqual([{ sessionCookie: [] }]);
    expect(security("/api/v1/videos", "get")).toEqual([{ apiKey: [] }, { sessionCookie: [] }]);
  });

  it("lists every tag with a description", () => {
    expect(doc.tags?.map((tag) => tag.name)).toEqual(API_TAGS.map((tag) => tag.name));
    for (const tag of doc.tags ?? []) expect(tag.description).toBeTruthy();
  });

  it("is what `pnpm --filter api openapi:export` writes, and that is what the docs commit", async () => {
    // A fresh process: once routes have served requests, Elysia adds `additionalProperties`
    // to the schemas it compiled, so this process's document is not the canonical export.
    const output = path.join(await mkdtemp(path.join(tmpdir(), "openapi-")), "openapi.json");
    // The export runs on Bun, the API's runtime, exactly as the package script does.
    const exporter = spawnSync("bun", ["run", "src/openapi/export.ts", output], {
      cwd: new URL("..", import.meta.url).pathname,
      // oxlint-disable-next-line no-restricted-properties -- the child needs PATH to find `bun`; nothing else leaks
      env: { PATH: process.env.PATH, SKIP_ENV_VALIDATION: "1" },
      stdio: ["ignore", "ignore", "pipe"],
      encoding: "utf8",
    });
    expect(exporter.status, exporter.stderr).toBe(0);

    const exported: unknown = JSON.parse(await readFile(output, "utf8"));
    const committed: unknown = JSON.parse(
      await readFile(new URL("../../docs/content/openapi.json", import.meta.url), "utf8"),
    );
    expect(exported).toEqual(committed);
  });
});
