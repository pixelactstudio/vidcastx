/**
 * A fresh install: docker-compose.prod.yml exactly as shipped (no test overlay: no SMTP, no AI),
 * started on empty volumes with a filled-in prod.env.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { urls } from "../src/config.ts";
import { signUp, uniqueToken } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";
import { journalMigrations, Stack } from "../src/stack.ts";

const stack = new Stack({ project: "vidcastx-selfhost" });

beforeAll(async () => {
  await stack.writeSettings();
  await stack.destroy();
  await stack.up();
});

afterAll(async () => {
  await stack.saveLogs("selfhost-fresh-install");
  await stack.destroy();
});

describe("a fresh self-hosted install", () => {
  it("migrates the empty database to the current schema", async () => {
    expect(await stack.exitCode("migrate")).toBe(0);
    expect(await stack.appliedMigrations()).toBe(await journalMigrations());
  });

  it("creates the storage bucket", async () => {
    expect(await stack.exitCode("minio-init")).toBe(0);
  });

  it("is healthy and serves the web app", async () => {
    expect((await fetch(`${urls.api}/ready`)).status).toBe(200);
    const signIn = await fetch(`${urls.app}/sign-in`);
    expect(signIn.status).toBe(200);
    expect(await signIn.text()).toContain("VidcastX");
  });

  it("lets the first user sign up without email (no SMTP configured) and create an organization", async () => {
    const session = await signUp("First Admin", `${uniqueToken("admin")}@example.com`);
    const orgId = await session.createOrganization(`First ${uniqueToken("org")}`);
    expect(orgId).not.toBe("");

    const insights = await parseJson(
      await session.get("/api/v1/videos"),
      z.object({ total: z.number() }),
      "list videos",
    );
    expect(insights.total).toBe(0);
  });
});
