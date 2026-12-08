/** Sign up, sign in and organizations, through the public auth API the web app uses. */
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { urls } from "../src/config.ts";
import { PASSWORD, signUp, uniqueToken } from "../src/lib/api-client.ts";
import { fetchPolitely, parseJson } from "../src/lib/http.ts";

describe("a self-hosted instance", () => {
  it("serves the API and the web app", async () => {
    expect((await fetch(`${urls.api}/health`)).status).toBe(200);
    expect((await fetch(`${urls.api}/ready`)).status).toBe(200);
    const signIn = await fetch(`${urls.app}/sign-in`);
    expect(signIn.status).toBe(200);
    expect(await signIn.text()).toContain("VidcastX");
  });
});

describe("accounts and organizations", () => {
  it("signs a user up, creates an organization and makes it active", async () => {
    const email = `${uniqueToken("signup")}@example.com`;
    const session = await signUp("Ada Signup", email);

    const orgId = await session.createOrganization(`Signup ${uniqueToken("org")}`);

    const current = await parseJson(
      await session.get("/api/auth/get-session"),
      z.object({ user: z.object({ email: z.string() }), session: z.object({ activeOrganizationId: z.string() }) }),
      "read the session",
    );
    expect(current.user.email).toBe(email);
    expect(current.session.activeOrganizationId).toBe(orgId);
    const organizations = await parseJson(
      await session.get("/api/auth/organization/list"),
      z.array(z.object({ id: z.string() })),
      "list organizations",
    );
    expect(organizations.map((organization) => organization.id)).toEqual([orgId]);
  });

  it("signs an existing user in with the right password only", async () => {
    const email = `${uniqueToken("signin")}@example.com`;
    await signUp("Ada Signin", email);

    const signIn = async (password: string) =>
      fetchPolitely(`${urls.api}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { origin: urls.app, "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

    expect((await signIn("not-the-password")).status).toBe(401);
    const accepted = await signIn(PASSWORD);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("refuses the API to a visitor who is not signed in", async () => {
    expect((await fetch(`${urls.api}/api/v1/videos`)).status).toBe(401);
  });
});
