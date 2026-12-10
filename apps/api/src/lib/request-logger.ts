import { logger } from "@bogeychan/elysia-logger";

/** Where log lines go (a pino destination): stdout unless a test captures them. */
export interface LogDestination {
  write: (line: string) => void;
}

/** The per-request log: one line per response or error. */
export function requestLogger(options: { stream?: LogDestination } = {}) {
  return logger(options.stream ? { stream: options.stream } : {});
}
