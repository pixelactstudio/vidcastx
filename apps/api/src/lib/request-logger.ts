import { format } from "node:util";
import { createPinoLogger, logger, serializers } from "@bogeychan/elysia-logger";

import { redactReferrer, redactUrl } from "./redact-url";

/** Where log lines go (a pino destination): stdout unless a test captures them. */
export interface LogDestination {
  write: (line: string) => void;
}

export const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface LogSettings {
  level: LogLevel;
  /** `json`: one JSON object per line, for log shippers. `text`: one readable line per entry. */
  format: "json" | "text";
}

const DEFAULT_SETTINGS: LogSettings = { level: "info", format: "json" };

/** What a request contributes to a log line: never the query values, token path segments or the Referer path. */
function serializeRequest(request: Request) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    referrer: redactReferrer(request.headers.get("referer")),
  };
}

const LEVEL_NAMES: Record<number, string> = {
  10: "TRACE",
  20: "DEBUG",
  30: "INFO",
  40: "WARN",
  50: "ERROR",
  60: "FATAL",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One pino JSON line as `time LEVEL message key=value`. Lines that are not pino JSON pass through. */
export function formatTextLine(line: string): string {
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return line;
  }
  if (!isRecord(entry)) return line;
  const { level, time, msg, pid: _pid, hostname: _hostname, request, responseTime, ...rest } = entry;
  const parts = [
    typeof time === "number" ? new Date(time).toISOString() : "",
    typeof level === "number" ? (LEVEL_NAMES[level] ?? String(level)) : "",
  ];
  if (isRecord(request)) parts.push(`${String(request.method)} ${String(request.url)}`);
  if (typeof responseTime === "number") parts.push(`${responseTime.toFixed(1)}ms`);
  if (typeof msg === "string") parts.push(msg);
  for (const [key, value] of Object.entries(rest)) parts.push(`${key}=${JSON.stringify(value)}`);
  return `${parts.filter(Boolean).join(" ")}\n`;
}

function destination(settings: LogSettings, stream: LogDestination | undefined): LogDestination | undefined {
  if (settings.format === "json") return stream;
  const target = stream ?? process.stdout;
  return {
    write: (line) => {
      target.write(formatTextLine(line));
    },
  };
}

function pinoOptions(settings: LogSettings, stream: LogDestination | undefined) {
  const target = destination(settings, stream);
  return {
    level: settings.level,
    serializers: { ...serializers, request: serializeRequest },
    ...(target ? { stream: target } : {}),
  };
}

/** The per-request log: one line per response or error, at `info`. */
export function requestLogger(options: { stream?: LogDestination; settings?: LogSettings } = {}) {
  return logger(pinoOptions(options.settings ?? DEFAULT_SETTINGS, options.stream));
}

const CONSOLE_METHODS = [
  { method: "error", level: "error" },
  { method: "warn", level: "warn" },
  { method: "info", level: "info" },
  { method: "log", level: "info" },
  { method: "debug", level: "debug" },
] as const;

/**
 * Sends `console.*` through the same logger, so background work (workers, crons) writes the
 * same format and honours LOG_LEVEL. An Error argument becomes the entry's `err` (with its stack).
 * `onError` sees every `console.error` that carried an Error, for error reporting.
 */
export function routeConsoleToLogger(
  options: { stream?: LogDestination; settings?: LogSettings; onError?: (error: Error, message: string) => void } = {},
): void {
  const log = createPinoLogger(pinoOptions(options.settings ?? DEFAULT_SETTINGS, options.stream));
  for (const { method, level } of CONSOLE_METHODS) {
    Reflect.set(console, method, (...args: unknown[]) => {
      const err = args.find((arg): arg is Error => arg instanceof Error);
      const message = format(...args.filter((arg) => arg !== err));
      if (err) {
        log[level]({ err }, message);
        if (method === "error") options.onError?.(err, message);
      } else {
        log[level](message);
      }
    });
  }
}

/**
 * Better Auth's level for LOG_LEVEL (it knows debug, info, warn, error and `off`). At the default
 * `info` it logs warnings and errors only: its info lines are per-request noise.
 */
export function authLogLevel(level: LogLevel = "info"): "debug" | "info" | "warn" | "error" | "off" {
  if (level === "trace" || level === "debug") return "debug";
  if (level === "info") return "warn";
  if (level === "fatal") return "error";
  if (level === "silent") return "off";
  return level;
}
