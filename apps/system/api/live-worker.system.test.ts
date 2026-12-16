/** The live worker runs in the stack (`live` profile): healthy, and able to authenticate with the API. */
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { Stack } from "../src/stack.ts";

// Runs inside the live worker's container, with its own environment.
const PROBE = `
const token = await fetch(process.env.API_URL + "/api/internal/token", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ clientId: process.env.LIVE_WORKER_ID, clientSecret: process.env.LIVE_WORKER_SECRET }),
});
const health = await fetch("http://127.0.0.1:" + process.env.LIVE_HTTP_PORT + "/health");
const files = await fetch("http://127.0.0.1:" + process.env.LIVE_HTTP_PORT + "/live/ls_none/index.m3u8");
console.log(JSON.stringify({ token: token.status, health: health.status, files: files.status }));
`;

const ProbeSchema = z.object({ token: z.number(), health: z.number(), files: z.number() });

describe("live worker", () => {
  it("is healthy, gets a worker token from the API and serves nothing it does not run", async () => {
    const output = await Stack.system().compose(
      ["exec", "-T", "live-worker", "node", "--input-type=module", "-e", PROBE],
      { capture: true },
    );

    expect(ProbeSchema.parse(JSON.parse(output.trim()))).toEqual({ token: 200, health: 200, files: 404 });
  });
});
