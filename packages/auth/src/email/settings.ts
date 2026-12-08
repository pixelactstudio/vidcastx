/**
 * Turns the raw email-related env values into the settings the mailer and
 * Better-Auth consume. Pure: the caller passes validated env values in.
 */

export interface EmailEnvValues {
  SMTP_HOST?: string | undefined;
  SMTP_PORT?: number | undefined;
  SMTP_USER?: string | undefined;
  SMTP_PASSWORD?: string | undefined;
  SMTP_SECURE?: boolean | undefined;
  EMAIL_FROM?: string | undefined;
  EMAIL_VERIFICATION_REQUIRED?: boolean | undefined;
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  /** Both set, or neither (open relay such as Mailpit). */
  auth: { user: string; pass: string } | null;
}

export interface EmailSettings {
  /** `null` when no SMTP server is configured: emails are logged instead of sent. */
  smtp: SmtpSettings | null;
  from: string;
  /** Whether email/password users must verify their address before signing in. */
  verificationRequired: boolean;
}

export const DEFAULT_SMTP_PORT = 587;
export const DEFAULT_EMAIL_FROM = "VidcastX <no-reply@localhost>";

function resolveSmtp(env: EmailEnvValues): SmtpSettings | null {
  if (!env.SMTP_HOST) return null;
  const { SMTP_USER: user, SMTP_PASSWORD: pass } = env;
  if ((user === undefined) !== (pass === undefined)) {
    throw new TypeError("SMTP_USER and SMTP_PASSWORD must be set together");
  }
  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? DEFAULT_SMTP_PORT,
    secure: env.SMTP_SECURE ?? false,
    auth: user !== undefined && pass !== undefined ? { user, pass } : null,
  };
}

/**
 * `EMAIL_VERIFICATION_REQUIRED` wins when set. Otherwise verification is
 * required exactly when SMTP is configured: without a way to send the link,
 * requiring it would lock every new user out.
 */
export function resolveEmailSettings(env: EmailEnvValues): EmailSettings {
  const smtp = resolveSmtp(env);
  return {
    smtp,
    from: env.EMAIL_FROM ?? DEFAULT_EMAIL_FROM,
    verificationRequired: env.EMAIL_VERIFICATION_REQUIRED ?? smtp !== null,
  };
}
