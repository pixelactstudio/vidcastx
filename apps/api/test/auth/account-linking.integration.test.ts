import { auth } from "@server/auth/server";
import { handleOAuthUserInfo } from "better-auth/oauth2";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { account, user } from "@vidcastx/database/schema/auth-schema";
import { resetDatabase } from "@vidcastx/testing/fixtures";

const VICTIM_EMAIL = "victim@example.com";

beforeEach(async () => {
  await resetDatabase();
});

async function createVerifiedUser(): Promise<string> {
  const { user: created } = await auth.api.signUpEmail({
    body: { name: "Victim", email: VICTIM_EMAIL, password: "correct-horse-battery" },
  });
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, created.id));
  return created.id;
}

/**
 * What Better-Auth's OAuth callback does once the provider returned a profile.
 * Called directly so the test needs no real Discord or GitHub.
 */
async function oauthSignIn(providerId: string, emailVerified: boolean) {
  const context = await auth.$context;
  // The callback endpoint's context; the linking decision only reads `context`
  // and returns before touching cookies when it refuses.
  const endpointContext = { context } as unknown as Parameters<typeof handleOAuthUserInfo>[0];
  return handleOAuthUserInfo(endpointContext, {
    userInfo: { id: "provider-user-1", email: VICTIM_EMAIL, name: "Attacker", emailVerified },
    account: { providerId, accountId: "provider-user-1" },
  });
}

describe("OAuth account linking", () => {
  it.each(["discord", "github"])(
    "does not link an unverified %s email to an existing verified account",
    async (providerId) => {
      const victimId = await createVerifiedUser();

      const result = await oauthSignIn(providerId, false);

      expect(result).toMatchObject({ error: "account not linked", data: null });
      const linked = await db
        .select({ providerId: account.providerId })
        .from(account)
        .where(eq(account.userId, victimId));
      expect(linked.map((row) => row.providerId)).toEqual(["credential"]);
    },
  );

  it("trusts no provider by name", async () => {
    const context = await auth.$context;
    expect(context.trustedProviders).toEqual([]);
  });
});
