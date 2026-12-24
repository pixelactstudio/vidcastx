import { randomUUID } from "node:crypto";

/** Where a Sentry-protocol server (Sentry, GlitchTip) takes events, from a DSN `https://<key>@<host>/<project>`. */
export interface ErrorReportingTarget {
  envelopeUrl: string;
  publicKey: string;
  dsn: string;
}

/** The envelope endpoint and key of a DSN, or null when it is not one. */
export function parseDsn(dsn: string): ErrorReportingTarget | null {
  if (!URL.canParse(dsn)) return null;
  const url = new URL(dsn);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const segments = url.pathname.split("/").filter(Boolean);
  const projectId = segments.pop();
  if (!url.username || !projectId) return null;
  const prefix = segments.length > 0 ? `/${segments.join("/")}` : "";
  return {
    envelopeUrl: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
    publicKey: decodeURIComponent(url.username),
    dsn,
  };
}

export interface ErrorEvent {
  error: Error;
  message?: string;
  release?: string | undefined;
  environment: string;
  tags?: Record<string, string>;
}

/** A Sentry envelope (header line, item header line, event line) for one error. */
export function buildEnvelope(target: ErrorReportingTarget, event: ErrorEvent, now: Date = new Date()): string {
  const eventId = randomUUID().replaceAll("-", "");
  const payload = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: "node",
    level: "error",
    logger: "vidcastx-api",
    environment: event.environment,
    ...(event.release ? { release: event.release } : {}),
    ...(event.tags ? { tags: event.tags } : {}),
    ...(event.message && event.message !== event.error.message ? { message: { formatted: event.message } } : {}),
    exception: { values: [{ type: event.error.name, value: event.error.message }] },
    extra: { stack: event.error.stack },
  };
  return [
    JSON.stringify({ event_id: eventId, sent_at: now.toISOString(), dsn: target.dsn }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(payload),
  ].join("\n");
}

export interface ErrorReporterOptions {
  dsn: string | undefined;
  release?: string | undefined;
  environment: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** The same message is sent at most once per this many milliseconds (a Redis outage logs every retry). */
  dedupeMs?: number;
}

export type ReportError = (error: Error, message?: string) => void;

/**
 * Sends errors to a Sentry-compatible server, fire and forget, without an SDK. With no DSN it does
 * nothing. A failed send is written to stderr directly, never through `console.error`, which may
 * itself report errors.
 */
export function createErrorReporter(options: ErrorReporterOptions): ReportError {
  const target = options.dsn ? parseDsn(options.dsn) : null;
  if (!target) return () => undefined;
  const send = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));
  const dedupeMs = options.dedupeMs ?? 60_000;
  const lastSent = new Map<string, number>();

  return function reportError(error, message) {
    const key = `${error.name}:${error.message}`;
    const now = Date.now();
    if (now - (lastSent.get(key) ?? -Infinity) < dedupeMs) return;
    lastSent.set(key, now);
    if (lastSent.size > 1000) lastSent.clear();

    const body = buildEnvelope(target, {
      error,
      message,
      release: options.release,
      environment: options.environment,
    });
    send(target.envelopeUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=vidcastx-api/1`,
      },
      body,
      signal: AbortSignal.timeout(5000),
    }).then(
      (response) => {
        if (!response.ok) process.stderr.write(`[error-reporting] server answered ${String(response.status)}\n`);
      },
      (sendError: unknown) => {
        process.stderr.write(`[error-reporting] could not send: ${String(sendError)}\n`);
      },
    );
  };
}
