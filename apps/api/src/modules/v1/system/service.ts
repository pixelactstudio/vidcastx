import type { Mailer } from "@vidcastx/auth/email";

import { testEmail } from "@vidcastx/auth/email";
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

import { emailSettings } from "../../../email/mailer";

export type TestEmailOutcome =
  | { ok: true; provider: Mailer["mode"]; delivered: boolean; messageId: string | null; to: string }
  | { ok: false; error: string };

async function emailOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
  return row?.email ?? null;
}

export const SystemService = {
  /**
   * Sends a test email to the caller's own address, directly through the
   * mailer (not the queue), so the provider's answer comes back in the
   * response: the error text when it refuses.
   */
  async sendTestEmail(mailer: Mailer, userId: string): Promise<TestEmailOutcome> {
    const to = await emailOf(userId);
    if (!to) return { ok: false, error: "Your account has no email address" };
    const content = testEmail({ brand: emailSettings.branding, provider: mailer.mode });
    try {
      const { messageId } = await mailer.send({ to, ...content });
      return { ok: true, provider: mailer.mode, delivered: mailer.mode !== "log", messageId, to };
    } catch (error) {
      console.error(`[email] test email through ${mailer.mode} failed`, error);
      const reason = error instanceof Error ? error.message : String(error);
      return { ok: false, error: `${mailer.mode} did not accept the test email: ${reason}` };
    }
  },
};
