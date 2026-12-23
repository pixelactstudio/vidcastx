/**
 * Turns the raw email-related env values into the settings the mailer and
 * Better-Auth consume. Pure: the caller passes validated env values in.
 */

import type { Mailbox } from "./mailbox";
import { mailboxDomain, parseMailbox } from "./mailbox";

export const EMAIL_PROVIDERS = ["smtp", "resend", "postmark", "sendgrid", "mailgun", "log"] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];
export type ApiEmailProvider = Exclude<EmailProvider, "smtp" | "log">;

export interface EmailEnvValues {
  EMAIL_PROVIDER?: EmailProvider | undefined;
  EMAIL_API_KEY?: string | undefined;
  EMAIL_API_BASE_URL?: string | undefined;
  MAILGUN_DOMAIN?: string | undefined;
  SMTP_HOST?: string | undefined;
  SMTP_PORT?: number | undefined;
  SMTP_USER?: string | undefined;
  SMTP_PASSWORD?: string | undefined;
  SMTP_SECURE?: boolean | undefined;
  SMTP_REQUIRE_TLS?: boolean | undefined;
  SMTP_TLS_REJECT_UNAUTHORIZED?: boolean | undefined;
  SMTP_CA_FILE?: string | undefined;
  EMAIL_FROM?: string | undefined;
  EMAIL_REPLY_TO?: string | undefined;
  EMAIL_VERIFICATION_REQUIRED?: boolean | undefined;
  EMAIL_PRODUCT_NAME?: string | undefined;
  EMAIL_LOGO_URL?: string | undefined;
  EMAIL_FOOTER_TEXT?: string | undefined;
  NODE_ENV?: string | undefined;
}

export interface SmtpSettings {
  host: string;
  port: number;
  /** TLS from the first byte (port 465). */
  secure: boolean;
  /** Refuse to send unless the server upgrades with STARTTLS (no effect when `secure`). */
  requireTls: boolean;
  /** Check the server's certificate. Off only for a relay with a self-signed certificate. */
  rejectUnauthorized: boolean;
  /** PEM file with the CA that signed the server's certificate (a private CA). */
  caFile: string | null;
  /** Both set, or neither (open relay such as Mailpit). */
  auth: { user: string; pass: string } | null;
}

export interface SmtpTransportSettings extends SmtpSettings {
  provider: "smtp";
}

export interface ApiTransportSettings {
  provider: ApiEmailProvider;
  apiKey: string;
  /** The provider's API origin, no trailing slash (Mailgun's EU region, a proxy). */
  baseUrl: string;
  /** The Mailgun sending domain; `null` for the other providers. */
  domain: string | null;
}

export type TransportSettings = { provider: "log" } | SmtpTransportSettings | ApiTransportSettings;

/** What every email shows: the product name, an optional logo and footer line. */
export interface EmailBranding {
  productName: string;
  /** An https image shown above the heading. */
  logoUrl: string | null;
  /** A line under every email: a postal address, a support contact. */
  footerText: string | null;
  /** The web app's address, named under every email; the API sets it from `APP_URL`. */
  appUrl?: string | undefined;
}

export interface EmailSettings {
  /** How mail leaves: an SMTP server, a provider's HTTP API, or `log` (nothing is sent). */
  transport: TransportSettings;
  from: Mailbox;
  replyTo: Mailbox | null;
  /** Whether email/password users must verify their address before signing in. */
  verificationRequired: boolean;
  branding: EmailBranding;
}

export const DEFAULT_SMTP_PORT = 587;
export const DEFAULT_EMAIL_FROM = "Vidcastx <no-reply@localhost>";
export const DEFAULT_PRODUCT_NAME = "Vidcastx";

export const DEFAULT_API_BASE_URLS: Record<ApiEmailProvider, string> = {
  resend: "https://api.resend.com",
  postmark: "https://api.postmarkapp.com",
  sendgrid: "https://api.sendgrid.com",
  mailgun: "https://api.mailgun.net",
};

/**
 * Domains no provider will deliver from (RFC 2606 and RFC 6761 names). In
 * production a From address on one of them is a leftover placeholder.
 */
const PLACEHOLDER_DOMAINS = new Set(["localhost", "example.com", "example.net", "example.org"]);
const PLACEHOLDER_SUFFIXES = [".localhost", ".example", ".invalid", ".example.com", ".example.net", ".example.org"];

function isPlaceholderDomain(domain: string): boolean {
  return PLACEHOLDER_DOMAINS.has(domain) || PLACEHOLDER_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}

/** The trimmed value, or `null` when it is unset or blank. */
function textOrNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed;
}

function chooseProvider(env: EmailEnvValues): EmailProvider {
  if (env.EMAIL_PROVIDER) return env.EMAIL_PROVIDER;
  return env.SMTP_HOST ? "smtp" : "log";
}

function resolveSmtp(env: EmailEnvValues): SmtpTransportSettings {
  if (!env.SMTP_HOST) throw new TypeError("EMAIL_PROVIDER=smtp needs SMTP_HOST");
  const { SMTP_USER: user, SMTP_PASSWORD: pass } = env;
  if ((user === undefined) !== (pass === undefined)) {
    throw new TypeError("SMTP_USER and SMTP_PASSWORD must be set together");
  }
  const auth = user !== undefined && pass !== undefined ? { user, pass } : null;
  return {
    provider: "smtp",
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? DEFAULT_SMTP_PORT,
    secure: env.SMTP_SECURE ?? false,
    // With a login, never send it (or a one-time link) over a connection a
    // man in the middle kept from upgrading. A relay without login (Mailpit,
    // a local Postfix) may stay plain.
    requireTls: env.SMTP_REQUIRE_TLS ?? auth !== null,
    rejectUnauthorized: env.SMTP_TLS_REJECT_UNAUTHORIZED ?? true,
    caFile: env.SMTP_CA_FILE ?? null,
    auth,
  };
}

/** `url` without its trailing slashes, in linear time (a regex like `/\/+$/` backtracks on long runs). */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}

function resolveApi(provider: ApiEmailProvider, env: EmailEnvValues): ApiTransportSettings {
  if (!env.EMAIL_API_KEY) throw new TypeError(`EMAIL_PROVIDER=${provider} needs EMAIL_API_KEY`);
  if (provider === "mailgun" && !env.MAILGUN_DOMAIN) {
    throw new TypeError("EMAIL_PROVIDER=mailgun needs MAILGUN_DOMAIN, the domain you send from in Mailgun");
  }
  return {
    provider,
    apiKey: env.EMAIL_API_KEY,
    baseUrl: withoutTrailingSlashes(env.EMAIL_API_BASE_URL ?? DEFAULT_API_BASE_URLS[provider]),
    domain: provider === "mailgun" ? (env.MAILGUN_DOMAIN ?? null) : null,
  };
}

function resolveTransport(env: EmailEnvValues): TransportSettings {
  const provider = chooseProvider(env);
  if (provider === "log") return { provider };
  if (provider === "smtp") return resolveSmtp(env);
  return resolveApi(provider, env);
}

/**
 * The From mailbox. Optional in log mode; required (and checked) once mail
 * is really sent, because a wrong one is only noticed when the first
 * verification email bounces and the new user is locked out.
 */
function resolveFrom(env: EmailEnvValues, transport: TransportSettings): Mailbox {
  if (transport.provider === "log") return parseMailbox(env.EMAIL_FROM ?? DEFAULT_EMAIL_FROM, "EMAIL_FROM");
  if (!env.EMAIL_FROM) {
    throw new TypeError(
      `EMAIL_FROM is required to send email (${transport.provider}), e.g. "Videos <no-reply@your-domain>"`,
    );
  }
  const from = parseMailbox(env.EMAIL_FROM, "EMAIL_FROM");
  if (env.NODE_ENV === "production" && isPlaceholderDomain(mailboxDomain(from))) {
    throw new TypeError(
      `EMAIL_FROM uses ${mailboxDomain(from)}, which cannot send mail: use an address on a domain you verified with your provider`,
    );
  }
  return from;
}

/**
 * `EMAIL_VERIFICATION_REQUIRED` wins when set. Otherwise verification is
 * required exactly when mail is really sent: without a way to send the link,
 * requiring it would lock every new user out.
 */
export function resolveEmailSettings(env: EmailEnvValues): EmailSettings {
  const transport = resolveTransport(env);
  return {
    transport,
    from: resolveFrom(env, transport),
    replyTo: env.EMAIL_REPLY_TO ? parseMailbox(env.EMAIL_REPLY_TO, "EMAIL_REPLY_TO") : null,
    verificationRequired: env.EMAIL_VERIFICATION_REQUIRED ?? transport.provider !== "log",
    branding: {
      productName: textOrNull(env.EMAIL_PRODUCT_NAME) ?? DEFAULT_PRODUCT_NAME,
      logoUrl: env.EMAIL_LOGO_URL ?? null,
      footerText: textOrNull(env.EMAIL_FOOTER_TEXT),
    },
  };
}
