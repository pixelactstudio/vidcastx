import type { Mailer } from "@vidcastx/auth/email";

import { createMailer, resolveEmailSettings } from "@vidcastx/auth/email";

import { webAppOrigin } from "../auth/app-origin";
import { env } from "../env";

/**
 * The instance's email settings, checked at startup: a wrong EMAIL_FROM, a
 * provider without its key or a lone SMTP_USER stop the API with a clear
 * message instead of failing at the first sign-up.
 */
const resolved = resolveEmailSettings(env);
export const emailSettings = { ...resolved, branding: { ...resolved.branding, appUrl: webAppOrigin(env) } };

let active: Mailer = createMailer({
  transport: emailSettings.transport,
  from: emailSettings.from,
  replyTo: emailSettings.replyTo,
  // Log mode prints the one-time links, so only while developing locally.
  logMessageBodies: env.NODE_ENV === "development",
});

/** The mailer that really delivers: the email worker and the test-email endpoint use it. */
export function mailer(): Mailer {
  return active;
}

/** Test seam: deliver through a fake provider. */
export function setMailer(next: Mailer): void {
  active = next;
}
