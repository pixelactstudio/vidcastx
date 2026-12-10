import { logger, serializers } from "@bogeychan/elysia-logger";

import { redactReferrer, redactUrl } from "./redact-url";

/** Where log lines go (a pino destination): stdout unless a test captures them. */
export interface LogDestination {
  write: (line: string) => void;
}

/** What a request contributes to a log line: never the query values, token path segments or the Referer path. */
function serializeRequest(request: Request) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    referrer: redactReferrer(request.headers.get("referer")),
  };
}

/** The per-request log: one line per response or error. */
export function requestLogger(options: { stream?: LogDestination } = {}) {
  return logger({
    serializers: { ...serializers, request: serializeRequest },
    ...(options.stream ? { stream: options.stream } : {}),
  });
}
