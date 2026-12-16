/**
 * HTTP API transports for Resend, Postmark, SendGrid and Mailgun, written
 * with `fetch` (no provider SDKs). Each one turns a message into the
 * provider's request and reads back the message ID or the refusal.
 */

import type { Mailbox } from "./mailbox";
import type { ApiEmailProvider, ApiTransportSettings } from "./settings";
import { formatMailbox } from "./mailbox";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendResult {
  /** The provider's ID for the message (for its logs and bounce reports); `null` when nothing was sent. */
  messageId: string | null;
}

/** Whether a check of the credentials ran (`verified`) or the provider offers none without sending (`skipped`). */
export type VerifyResult = "verified" | "skipped";

export interface Envelope {
  from: Mailbox;
  replyTo: Mailbox | null;
}

const API_TIMEOUT_MS = 15_000;

/** A provider answered with an error status. `status` says whether trying again can help. */
export class EmailProviderError extends Error {
  readonly provider: ApiEmailProvider;
  readonly status: number;

  constructor(provider: ApiEmailProvider, status: number, detail: string) {
    super(`${provider} refused the request (HTTP ${String(status)}): ${detail}`);
    this.name = "EmailProviderError";
    this.provider = provider;
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numberField(value: unknown, field: string): number | null {
  if (!isRecord(value)) return null;
  const found = value[field];
  return typeof found === "number" ? found : null;
}

/**
 * True when sending the same message again cannot succeed: the provider
 * refused it (a 4xx other than a timeout or a rate limit), or an SMTP server
 * answered with a permanent 5xx reply. Network errors, timeouts, rate limits
 * and server errors are worth retrying.
 */
export function isPermanentEmailFailure(error: unknown): boolean {
  if (error instanceof EmailProviderError) {
    return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
  }
  const smtpReply = numberField(error, "responseCode");
  return smtpReply !== null && smtpReply >= 500 && smtpReply < 600;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) return text;
    throw error;
  }
}

function stringField(value: unknown, field: string): string | null {
  if (!isRecord(value)) return null;
  const found = value[field];
  return typeof found === "string" ? found : null;
}

/** The human-readable part of a provider's error body, whatever its shape. */
function errorDetail(body: unknown): string {
  if (typeof body === "string") return body.slice(0, 500);
  const direct = stringField(body, "message") ?? stringField(body, "Message");
  if (direct) return direct;
  // SendGrid: { errors: [{ message }] }
  const errors = isRecord(body) ? body.errors : null;
  if (Array.isArray(errors)) {
    const messages = errors.map((entry) => stringField(entry, "message")).filter((entry) => entry !== null);
    if (messages.length > 0) return messages.join("; ");
  }
  return "no details in the response";
}

interface ProviderRequest {
  path: string;
  method?: "GET" | "POST";
  headers: Record<string, string>;
  body?: string | URLSearchParams;
}

interface ProviderSpec {
  /** The request that sends `message`. */
  send: (message: MailMessage, envelope: Envelope, settings: ApiTransportSettings) => ProviderRequest;
  /** Where the message ID is in a successful answer. */
  messageId: (body: unknown, response: Response) => string | null;
  /** A request that checks the key without sending, or `null` when the provider has none. */
  verify: ((settings: ApiTransportSettings) => ProviderRequest) | null;
}

const JSON_HEADERS = { "content-type": "application/json", accept: "application/json" };

function bearer(settings: ApiTransportSettings): Record<string, string> {
  return { authorization: `Bearer ${settings.apiKey}` };
}

function mailgunAuth(settings: ApiTransportSettings): Record<string, string> {
  return { authorization: `Basic ${btoa(`api:${settings.apiKey}`)}` };
}

function mailgunDomain(settings: ApiTransportSettings): string {
  if (!settings.domain) throw new TypeError("Mailgun needs MAILGUN_DOMAIN");
  return encodeURIComponent(settings.domain);
}

function sendgridAddress(mailbox: Mailbox): { email: string; name?: string } {
  return mailbox.name ? { email: mailbox.address, name: mailbox.name } : { email: mailbox.address };
}

const PROVIDERS: Record<ApiEmailProvider, ProviderSpec> = {
  resend: {
    send: (message, { from, replyTo }, settings) => ({
      path: "/emails",
      headers: { ...JSON_HEADERS, ...bearer(settings) },
      body: JSON.stringify({
        from: formatMailbox(from),
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(replyTo ? { reply_to: formatMailbox(replyTo) } : {}),
      }),
    }),
    messageId: (body) => stringField(body, "id"),
    // A sending-only key (the recommended kind) may not read anything, so there is nothing to check without sending.
    verify: null,
  },
  postmark: {
    send: (message, { from, replyTo }, settings) => ({
      path: "/email",
      headers: { ...JSON_HEADERS, "x-postmark-server-token": settings.apiKey },
      body: JSON.stringify({
        From: formatMailbox(from),
        To: message.to,
        Subject: message.subject,
        TextBody: message.text,
        HtmlBody: message.html,
        ...(replyTo ? { ReplyTo: formatMailbox(replyTo) } : {}),
        MessageStream: "outbound",
      }),
    }),
    messageId: (body) => stringField(body, "MessageID"),
    verify: (settings) => ({
      path: "/server",
      method: "GET",
      headers: { accept: "application/json", "x-postmark-server-token": settings.apiKey },
    }),
  },
  sendgrid: {
    send: (message, { from, replyTo }, settings) => ({
      path: "/v3/mail/send",
      headers: { ...JSON_HEADERS, ...bearer(settings) },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: sendgridAddress(from),
        ...(replyTo ? { reply_to: sendgridAddress(replyTo) } : {}),
        subject: message.subject,
        content: [
          { type: "text/plain", value: message.text },
          { type: "text/html", value: message.html },
        ],
      }),
    }),
    messageId: (_body, response) => response.headers.get("x-message-id"),
    verify: (settings) => ({
      path: "/v3/scopes",
      method: "GET",
      headers: { accept: "application/json", ...bearer(settings) },
    }),
  },
  mailgun: {
    send: (message, { from, replyTo }, settings) => {
      const form = new URLSearchParams({
        from: formatMailbox(from),
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      if (replyTo) form.set("h:Reply-To", formatMailbox(replyTo));
      return { path: `/v3/${mailgunDomain(settings)}/messages`, headers: mailgunAuth(settings), body: form };
    },
    messageId: (body) => stringField(body, "id"),
    verify: (settings) => ({
      path: `/v3/domains/${mailgunDomain(settings)}`,
      method: "GET",
      headers: mailgunAuth(settings),
    }),
  },
};

export interface ApiTransport {
  send: (message: MailMessage) => Promise<SendResult>;
  verify: () => Promise<VerifyResult>;
}

/** The HTTP transport for one provider. `fetch` is injectable so tests answer for the provider. */
export function createApiTransport(
  settings: ApiTransportSettings,
  envelope: Envelope,
  fetchImpl: typeof fetch = fetch,
): ApiTransport {
  const spec = PROVIDERS[settings.provider];

  async function call(request: ProviderRequest): Promise<{ body: unknown; response: Response }> {
    const response = await fetchImpl(`${settings.baseUrl}${request.path}`, {
      method: request.method ?? "POST",
      headers: request.headers,
      ...(request.body === undefined ? {} : { body: request.body }),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const body = await readBody(response);
    if (!response.ok) throw new EmailProviderError(settings.provider, response.status, errorDetail(body));
    return { body, response };
  }

  return {
    send: async (message) => {
      const { body, response } = await call(spec.send(message, envelope, settings));
      return { messageId: spec.messageId(body, response) };
    },
    verify: async () => {
      if (!spec.verify) return "skipped";
      await call(spec.verify(settings));
      return "verified";
    },
  };
}
