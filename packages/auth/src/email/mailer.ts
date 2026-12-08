import { createTransport } from "nodemailer";

import type { SmtpSettings } from "./settings";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  /** `smtp` delivers mail; `log` only writes it to the console (no SMTP server configured). */
  readonly mode: "smtp" | "log";
  /** Resolves once the server accepted the message; rejects when delivery failed. */
  send: (message: MailMessage) => Promise<void>;
}

/** The slice of a nodemailer transport the mailer uses (tests substitute it). */
export interface MailTransport {
  sendMail: (message: MailMessage & { from: string }) => Promise<unknown>;
}

export interface SmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
}

export interface MailerConfig {
  smtp: SmtpSettings | null;
  from: string;
  /**
   * Log mode only: print the whole message (which holds the one-time link).
   * Enable in development; keep it off wherever logs are retained.
   */
  logMessageBodies: boolean;
}

export interface MailerDeps {
  createTransport?: (options: SmtpTransportOptions) => MailTransport;
}

const SMTP_TIMEOUT_MS = 15_000;

function toTransportOptions(smtp: SmtpSettings): SmtpTransportOptions {
  return { host: smtp.host, port: smtp.port, secure: smtp.secure, ...(smtp.auth ? { auth: smtp.auth } : {}) };
}

function defaultCreateTransport(options: SmtpTransportOptions): MailTransport {
  return createTransport({
    ...options,
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
}

function createLogMailer(logMessageBodies: boolean): Mailer {
  return {
    mode: "log",
    send: (message) => {
      console.warn(`[email] SMTP is not configured, so this email was not sent: "${message.subject}"`);
      if (logMessageBodies) console.warn(`[email] to: ${message.to}\n${message.text}`);
      return Promise.resolve();
    },
  };
}

function createSmtpMailer(smtp: SmtpSettings, from: string, deps: MailerDeps): Mailer {
  const transport = (deps.createTransport ?? defaultCreateTransport)(toTransportOptions(smtp));
  return {
    mode: "smtp",
    send: async (message) => {
      await transport.sendMail({ ...message, from });
    },
  };
}

/** Picks the SMTP transport when configured, otherwise the logging fallback. */
export function createMailer(config: MailerConfig, deps: MailerDeps = {}): Mailer {
  if (config.smtp) return createSmtpMailer(config.smtp, config.from, deps);
  return createLogMailer(config.logMessageBodies);
}
