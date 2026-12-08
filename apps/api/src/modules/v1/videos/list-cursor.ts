/**
 * Opaque keyset cursor for the video list: the sort timestamp of the last
 * row (Postgres text form, so microseconds survive the round trip) and its
 * id, which breaks ties between videos created in the same instant.
 */
export interface ListCursor {
  at: string;
  id: string;
}

const TIMESTAMP_TEXT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;
const VIDEO_ID = /^vid_[\w-]+$/;

export function encodeListCursor(cursor: ListCursor): string {
  return Buffer.from(JSON.stringify([cursor.at, cursor.id])).toString("base64url");
}

/** The cursor a client sent back, or null when it is not one this API issued. */
export function decodeListCursor(raw: string): ListCursor | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch (error) {
    // A malformed cursor is the client's mistake (400), not a server fault.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) return null;
  const [at, id]: unknown[] = parsed;
  if (typeof at !== "string" || typeof id !== "string") return null;
  if (!TIMESTAMP_TEXT.test(at) || !VIDEO_ID.test(id)) return null;
  return { at, id };
}
