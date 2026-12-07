import { app } from "@server/app";
import { createAuthProvidersController } from "@server/modules/config";
import { describe, expect, it } from "bun:test";
import { Elysia } from "elysia";

async function listed(server: { handle: (request: Request) => Response | Promise<Response> }) {
  const res = await server.handle(new Request("http://localhost/api/auth-providers"));
  const body: unknown = await res.json();
  return { status: res.status, body };
}

describe("GET /api/auth-providers", () => {
  it("lists nothing when no social provider is configured", async () => {
    const server = new Elysia().use(createAuthProvidersController({}));
    expect(await listed(server)).toEqual({ status: 200, body: { providers: [] } });
  });

  it("lists only providers with both an id and a secret", async () => {
    const server = new Elysia().use(
      createAuthProvidersController({
        githubClientId: "id",
        githubClientSecret: "secret",
        discordClientId: "id-only",
      }),
    );
    expect(await listed(server)).toEqual({ status: 200, body: { providers: ["github"] } });
  });

  it("is public and served by the real app", async () => {
    const result = await listed(app);
    expect(result.status).toBe(200);
    expect(result.body).toHaveProperty("providers");
  });
});
