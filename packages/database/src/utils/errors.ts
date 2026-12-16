/**
 * Postgres SQLSTATEs for text the database cannot store, whatever the caller
 * sent: a NUL byte in a text column (22021, invalid byte sequence for
 * encoding UTF8) or `\u0000` inside jsonb (22P05, untranslatable character).
 */
const UNSTORABLE_TEXT_STATES = new Set(["22021", "22P05"]);

/** Drizzle wraps the driver's error as `cause`; look a few levels down for the SQLSTATE. */
const MAX_CAUSE_DEPTH = 5;

/**
 * The SQLSTATE when `error` (or one of its causes) is Postgres refusing text
 * it cannot store, otherwise `undefined`. Returns only the code: the error
 * itself carries the query and its parameters, which must not be logged.
 */
export function unstorableTextState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current instanceof Error; depth++) {
    if ("code" in current && typeof current.code === "string" && UNSTORABLE_TEXT_STATES.has(current.code)) {
      return current.code;
    }
    current = current.cause;
  }
  return undefined;
}
