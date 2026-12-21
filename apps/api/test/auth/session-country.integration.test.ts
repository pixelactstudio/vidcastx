import { AUTH_CLIENT_COUNTRY_HEADER } from "@server/auth/client-ip";
import { auth } from "@server/auth/server";
import { describe, expect, it } from "vitest";

import { desc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { session, user } from "@vidcastx/database/schema/auth-schema";

import { useTestApp } from "../helpers/app";

useTestApp();

const ACCOUNT = { name: "Traveller", email: "traveller@test.vidcastx.dev", password: "correct-horse-battery" };

async function latestCountry(userId: string): Promise<string | null | undefined> {
  const [row] = await db
    .select({ country: session.country })
    .from(session)
    .where(eq(session.userId, userId))
    .orderBy(desc(session.createdAt))
    .limit(1);
  return row?.country;
}

describe("a session's country", () => {
  it("is what the API stamped on the sign-in request, and empty when it knows none", async () => {
    const { user: created } = await auth.api.signUpEmail({ body: ACCOUNT });
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, created.id));
    const credentials = { email: ACCOUNT.email, password: ACCOUNT.password };

    await auth.api.signInEmail({ body: credentials, headers: new Headers() });
    expect(await latestCountry(created.id)).toBeNull();

    // Sessions are ordered by creation time; a later millisecond keeps the newest one last.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await auth.api.signInEmail({ body: credentials, headers: new Headers({ [AUTH_CLIENT_COUNTRY_HEADER]: "PT" }) });
    expect(await latestCountry(created.id)).toBe("PT");
  });
});
