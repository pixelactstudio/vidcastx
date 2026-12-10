import { app } from "@server/app";
import { describe, expect, it } from "vitest";

import { useTestApp } from "./helpers/app";

useTestApp();

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

function get(path: string, headers: Record<string, string> = {}): Promise<Response> {
  return app.handle(new Request(`http://localhost:4001${path}`, { headers }));
}

// API-25: every response names its request, so a caller can quote it to whoever runs the server.
describe("X-Request-Id", () => {
  it("is on successes and errors alike", async () => {
    for (const response of [
      await get("/health"),
      await get("/api/v1/videos"),
      await get("/api/v1/no-such-route"),
    ]) {
      expect(response.headers.get("x-request-id")).toMatch(UUID);
    }
  });

  it("echoes the caller's ID when it is a plain token, and replaces anything else", async () => {
    expect((await get("/api/v1/videos", { "x-request-id": "trace-42.a_b" })).headers.get("x-request-id")).toBe(
      "trace-42.a_b",
    );
    const replaced = await get("/api/v1/videos", { "x-request-id": "bad id\twith spaces" });
    expect(replaced.headers.get("x-request-id")).toMatch(UUID);
  });

  it("gives each request its own", async () => {
    const [a, b] = await Promise.all([get("/health"), get("/health")]);
    expect(a?.headers.get("x-request-id")).not.toBe(b?.headers.get("x-request-id"));
  });
});
