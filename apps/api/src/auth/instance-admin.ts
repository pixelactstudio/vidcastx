import { env } from "@server/env";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

/**
 * Who administers the instance as a whole (as opposed to one organization):
 * the signed-in users whose verified email is in `INSTANCE_ADMIN_EMAILS`.
 * Mutable so tests can name one; production reads the environment once.
 */
export const instanceAdminSettings = {
  emails: new Set(env.INSTANCE_ADMIN_EMAILS),
};

/** True when `userId` is a signed-in user (not an API key) with a verified email on the admin list. */
export async function isInstanceAdmin(userId: string | null): Promise<boolean> {
  if (userId === null || instanceAdminSettings.emails.size === 0) return false;
  const [row] = await db
    .select({ email: user.email, emailVerified: user.emailVerified, deletedAt: user.deletedAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || row.deletedAt !== null || !row.emailVerified) return false;
  return instanceAdminSettings.emails.has(row.email.toLowerCase());
}
