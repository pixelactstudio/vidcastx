import { readFileSync } from "node:fs";

import { createTransport } from "nodemailer";

import type { Mailbox } from "./mailbox";
import type { MailMessage, SendResult, VerifyResult } from "./providers";
import type { EmailProvider, SmtpSettings, TransportSettings } from "./settings";
import { formatMailbox } from "./mailbox";
import { createApiTransport } from "./providers";

export type { MailMessage, SendResult, VerifyResult } from "./providers";

export interface Mailer {
  /** How mail leaves: `log` only writes it to the console (nothing configured). */
  readonly mode: EmailProvider;
  /** Resolves once the server or provider accepted the message; rejects when delivery failed. */
  send: (message: MailMessage) => Promise<SendResult>;
  /** Checks the connection and credentials without sending; rejects with the server's error. */
  verify: () => Promise<VerifyResult>;
}

/** What Better-Auth's email hooks need: somewhere to hand a message (the API's email queue). */
export interface MailSender {
  send: (message: MailMessage) => Promise<void>;
}

/** The slice of a nodemailer transport the mailer uses (tests substitute it). */
export interface MailTransport {
  sendMail: (message: MailMessage & { from: string; replyTo?: string }) => Promise<{ messageId?: string }>;
  verify: () => Promise<unknown>;
}

export interface SmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  tls: { rejectUnauthorized: boolean; ca?: string };
  auth?: { user: string; pass: string };
}

export interface MailerConfig {
  transport: TransportSettings;
  from: Mailbox;
  replyTo: Mailbox | null;
  /**
   * Log mode only: print the whole message (which holds the one-time link).
   * Enable in development; keep it off wherever logs are retained.
   */
  logMessageBodies: boolean;
}

export interface MailerDeps {
  createTransport?: (options: SmtpTransportOptions) => MailTransport;
  fetch?: typeof fetch;
  readFile?: (path: string) => string;
}

const SMTP_TIMEOUT_MS = 15_000;

function readCaFile(path: string): string {
  return readFileSync(path, "utf8");
}

function toTransportOptions(smtp: SmtpSettings, readFile: (path: string) => string): SmtpTransportOptions {
  return {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: smtp.requireTls,
    tls: { rejectUnauthorized: smtp.rejectUnauthorized, ...(smtp.caFile ? { ca: readFile(smtp.caFile) } : {}) },
    ...(smtp.auth ? { auth: smtp.auth } : {}),
  };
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
      console.warn(`[email] Email is not configured, so this email was not sent: "${message.subject}"`);
      if (logMessageBodies) console.warn(`[email] to: ${message.to}\n${message.text}`);
      return Promise.resolve({ messageId: null });
    },
    verify: () => Promise.resolve("skipped"),
  };
}

function createSmtpMailer(smtp: SmtpSettings, config: MailerConfig, deps: MailerDeps): Mailer {
  const transport = (deps.createTransport ?? defaultCreateTransport)(
    toTransportOptions(smtp, deps.readFile ?? readCaFile),
  );
  const from = formatMailbox(config.from);
  const replyTo = config.replyTo ? { replyTo: formatMailbox(config.replyTo) } : {};
  return {
    mode: "smtp",
    send: async (message) => {
      const info = await transport.sendMail({ ...message, from, ...replyTo });
      return { messageId: info.messageId ?? null };
    },
    verify: async () => {
      await transport.verify();
      return "verified";
    },
  };
}

/** Builds the mailer for the configured transport: SMTP, a provider's HTTP API, or the logging fallback. */
export function createMailer(config: MailerConfig, deps: MailerDeps = {}): Mailer {
  const { transport } = config;
  if (transport.provider === "log") return createLogMailer(config.logMessageBodies);
  if (transport.provider === "smtp") return createSmtpMailer(transport, config, deps);
  const api = createApiTransport(transport, { from: config.from, replyTo: config.replyTo }, deps.fetch);
  return { mode: transport.provider, send: api.send, verify: api.verify };
}
