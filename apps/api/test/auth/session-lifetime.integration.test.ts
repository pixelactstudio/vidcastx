import type { Mailer } from "@vidcastx/auth/email";
import { auth as apiAuth } from "@server/auth/server";
import { beforeEach, describe, expect, it } from "vitest";

import { initAuth } from "@vidcastx/auth";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { session } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const silentMailer: Mailer = { mode: "log", send: () => Promise.resolve() };
const HOUR = 60 * 60;

beforeEach(async () => {
  await resetDatabase();
});

describe("session lifetime", () => {
  it("ends a session after the configured time without use", async () => {
    const auth = initAuth({
      baseURL: "http://localhost:4001",
      secret: "test-better-auth-secret-at-least-32-characters",
      trustedOrigins: ["http://localhost:4000"],
      sessionMaxAgeSeconds: HOUR,
      sessionUpdateAgeSeconds: 60,
      email: { mailer: silentMailer, appUrl: "http://localhost:4000", verificationRequired: false },
    });
    const before = Date.now();

    const { user } = await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.com", password: "correct-horse-battery" },
    });

    const [row] = await db.select({ expiresAt: session.expiresAt }).from(session).where(eq(session.userId, user.id));
    const lifetime = (row?.expiresAt.getTime() ?? 0) - before;
    expect(lifetime).toBeGreaterThan((HOUR - 60) * 1000);
    expect(lifetime).toBeLessThanOrEqual((HOUR + 60) * 1000);
  });

  it("keeps Better Auth's 7 days and 1 day by default in the API", async () => {
    const { options } = await apiAuth.$context;
    expect(options.session).toMatchObject({ expiresIn: 7 * 24 * HOUR, updateAge: 24 * HOUR });
  });
});
