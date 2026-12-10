import type { Mailer } from "@vidcastx/auth/email";

/**
 * Checks the email transport once at startup and says what it found. Never
 * fatal: a mail server that is down for a moment must not keep the API from
 * starting, but wrong credentials or a blocked port show up in the log now
 * instead of at the first sign-up.
 */
export async function verifyEmailTransport(mailer: Mailer): Promise<"verified" | "skipped" | "failed"> {
  if (mailer.mode === "log") {
    console.warn("[email] Email is not configured (log mode): emails are written to this log and not sent");
    return "skipped";
  }
  try {
    const result = await mailer.verify();
    if (result === "verified") console.warn(`[email] Sending through ${mailer.mode}: connection and credentials OK`);
    else
      console.warn(`[email] Sending through ${mailer.mode}: it cannot be checked without sending; send a test email`);
    return result;
  } catch (error) {
    console.error(`[email] Sending through ${mailer.mode} will fail: the check was refused`, error);
    return "failed";
  }
}
