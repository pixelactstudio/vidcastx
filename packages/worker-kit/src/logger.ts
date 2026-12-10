/**
 * A small JSON-lines logger for the workers: one object per line on stdout
 * (debug, info) or stderr (warn, error), with the time, the level, a message
 * and the fields of the logger and the call, so `docker logs` and any log
 * shipper can filter by job or video.
 */

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug: (message: string, fields?: LogFields) => void;
  info: (message: string, fields?: LogFields) => void;
  warn: (message: string, fields?: LogFields) => void;
  error: (message: string, fields?: LogFields) => void;
  /** A logger that adds `fields` to every line. */
  child: (fields: LogFields) => Logger;
}

/** Where lines go; tests pass their own. */
export type LogSink = (level: LogLevel, line: string) => void;

const writeToProcess: LogSink = (level, line) => {
  const stream = level === "warn" || level === "error" ? process.stderr : process.stdout;
  stream.write(`${line}\n`);
};

/** An error as plain fields: its name, message, stack and cause, which JSON.stringify would drop. */
export function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const serialized: Record<string, unknown> = { name: error.name, message: error.message, stack: error.stack };
  for (const [key, value] of Object.entries(error)) serialized[key] = value;
  if (error.cause !== undefined) serialized.cause = serializeError(error.cause);
  return serialized;
}

function serializeFields(fields: LogFields): LogFields {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, serializeError(value)]));
}

function stringify(record: LogFields): string {
  try {
    return JSON.stringify(record);
  } catch (error) {
    // A cycle or a BigInt in the fields: keep the line, lose the fields.
    const { time, level, msg } = record;
    return JSON.stringify({ time, level, msg, fields: "unserializable", serializeError: String(error) });
  }
}

export function createLogger(options: { level?: LogLevel; fields?: LogFields; sink?: LogSink } = {}): Logger {
  const { level = "info", fields = {}, sink = writeToProcess } = options;
  const threshold = LOG_LEVELS.indexOf(level);

  const write = (lineLevel: LogLevel, message: string, extra: LogFields = {}): void => {
    if (LOG_LEVELS.indexOf(lineLevel) < threshold) return;
    const record = {
      time: new Date().toISOString(),
      level: lineLevel,
      msg: message,
      ...serializeFields(fields),
      ...serializeFields(extra),
    };
    sink(lineLevel, stringify(record));
  };

  return {
    debug: (message, extra) => {
      write("debug", message, extra);
    },
    info: (message, extra) => {
      write("info", message, extra);
    },
    warn: (message, extra) => {
      write("warn", message, extra);
    },
    error: (message, extra) => {
      write("error", message, extra);
    },
    child: (extra) => createLogger({ level, sink, fields: { ...fields, ...extra } }),
  };
}
