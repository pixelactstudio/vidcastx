/** API keys: created by a signed-in owner, used by servers, revoked for good. */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { ApiClient, newTenant } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";

const KeyListSchema = z.object({
  keys: z.array(z.object({ id: z.string(), name: z.string(), prefix: z.string(), revokedAt: z.string().nullable() })),
});

let tenant: Tenant;

beforeAll(async () => {
  tenant = await newTenant("keys");
});

describe("API keys", () => {
  it("shows the secret once and lists the key by its prefix only", async () => {
    const secret = await tenant.session.createApiKey("deploy bot");
    expect(secret).toMatch(/^vcx_live_/);

    const list = await parseJson(await tenant.session.get("/api/v1/api-keys"), KeyListSchema, "list keys");
    const key = list.keys.find((candidate) => candidate.name === "deploy bot");
    expect(key).toBeDefined();
    expect(secret.startsWith(key?.prefix ?? "-")).toBe(true);
    expect(JSON.stringify(list)).not.toContain(secret);
  });

  it("lets a server use the API with the key, but not manage keys", async () => {
    expect((await tenant.api.request("GET", "/api/v1/videos")).status).toBe(200);
    expect((await tenant.api.request("GET", "/api/v1/api-keys")).status).toBe(403);
    expect((await tenant.api.request("POST", "/api/v1/api-keys", { name: "escalation" })).status).toBe(403);
  });

  it("stops accepting a key once it is revoked", async () => {
    const secret = await tenant.session.createApiKey("short lived");
    const client = new ApiClient(secret);
    expect((await client.request("GET", "/api/v1/videos")).status).toBe(200);

    const list = await parseJson(await tenant.session.get("/api/v1/api-keys"), KeyListSchema, "list keys");
    const key = list.keys.find((candidate) => candidate.name === "short lived");
    const revoked = await tenant.session.request("DELETE", `/api/v1/api-keys/${key?.id ?? ""}`);
    expect(revoked.status).toBe(200);

    expect((await client.request("GET", "/api/v1/videos")).status).toBe(401);
  });

  it("rejects a key that never existed", async () => {
    expect((await new ApiClient("vcx_live_notarealkey00000000000000").request("GET", "/api/v1/videos")).status).toBe(
      401,
    );
  });
});
