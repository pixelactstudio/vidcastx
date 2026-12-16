import type { AuthPageSettings } from "@server/modules/config";
import { app } from "@server/app";
import { createAuthProvidersController } from "@server/modules/config";
import { Elysia } from "elysia";
import { describe, expect, it } from "vitest";

const OPEN: AuthPageSettings = {
  signUp: "open",
  captcha: null,
  emailDelivery: "smtp",
  password: true,
  signUpDomains: [],
};

async function listed(server: { handle: (request: Request) => Response | Promise<Response> }) {
  const res = await server.handle(new Request("http://localhost/api/auth-providers"));
  const body: unknown = await res.json();
  return { status: res.status, body };
}

describe("GET /api/auth-providers", () => {
  it("lists nothing when no social provider is configured", async () => {
    const server = new Elysia().use(createAuthProvidersController({}, OPEN));
    expect(await listed(server)).toEqual({ status: 200, body: { providers: [], ...OPEN } });
  });

  it("lists only providers with both an id and a secret", async () => {
    const server = new Elysia().use(
      createAuthProvidersController(
        {
          googleClientId: "id",
          googleClientSecret: "secret",
          githubClientId: "id",
          githubClientSecret: "secret",
          discordClientId: "id-only",
        },
        OPEN,
      ),
    );
    expect(await listed(server)).toEqual({ status: 200, body: { providers: ["google", "github"], ...OPEN } });
  });

  it("tells the web app the sign-up mode, the captcha site key and whether email is delivered", async () => {
    const settings: AuthPageSettings = {
      signUp: "invite-only",
      captcha: { provider: "turnstile", siteKey: "0x4AAA" },
      emailDelivery: "log",
      password: false,
      signUpDomains: ["example.com"],
    };
    const server = new Elysia().use(createAuthProvidersController({}, settings));
    const { body } = await listed(server);
    expect(body).toEqual({ providers: [], ...settings });
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("is public and served by the real app", async () => {
    const result = await listed(app);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ signUp: "open", captcha: null, emailDelivery: "log" });
  });
});
