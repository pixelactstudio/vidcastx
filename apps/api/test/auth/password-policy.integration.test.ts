import type { Mailer } from "@vidcastx/auth/email";
import { auth as apiAuth } from "@server/auth/server";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { resetDatabase } from "@vidcastx/testing/fixtures";


const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };

function buildAuth(passwordBreachCheck: boolean) {
  return initAuth({
    baseURL: "http://localhost:4001",
    secret: "test-better-auth-secret-at-least-32-characters",
    trustedOrigins: ["http://localhost:4000"],
    passwordBreachCheck,
    email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
  });
}

async function pluginIds(
  context: Promise<{ options: { plugins?: readonly { id: string }[] | undefined } }>,
): Promise<string[]> {
  const { options } = await context;
  return (options.plugins ?? []).map((plugin) => plugin.id);
}

beforeEach(async () => {
  await resetDatabase();
});

describe("password policy", () => {
  it("accepts a 128-character passphrase and refuses a longer one", async () => {
    const auth = buildAuth(false);
    const passphrase = "correct horse battery staple ".repeat(5).slice(0, 128);

    await expect(
      auth.api.signUpEmail({ body: { name: "Ada", email: "ada@example.com", password: passphrase } }),
    ).resolves.toMatchObject({ user: { email: "ada@example.com" } });
    await expect(
      auth.api.signUpEmail({ body: { name: "Bob", email: "bob@example.com", password: `${passphrase}x` } }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("checks new passwords against Have I Been Pwned only when asked", async () => {
    expect(await pluginIds(buildAuth(true).$context)).toContain("have-i-been-pwned");
    expect(await pluginIds(buildAuth(false).$context)).not.toContain("have-i-been-pwned");
    // Off by default: the test environment, like an offline install, sets nothing.
    expect(await pluginIds(apiAuth.$context)).not.toContain("have-i-been-pwned");
  });
});
