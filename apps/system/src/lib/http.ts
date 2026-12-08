import type { z } from "zod";

/** An HTTP answer the test did not expect. */
export class UnexpectedResponseError extends Error {
  readonly status: number;

  constructor(what: string, status: number, body: string) {
    super(`${what}: HTTP ${String(status)} ${body.slice(0, 500)}`);
    this.name = "UnexpectedResponseError";
    this.status = status;
  }
}

/** Reads a successful JSON response through `schema`; throws with the body on any other status. */
export async function parseJson<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new UnexpectedResponseError(what, response.status, text);
  return schema.parse(JSON.parse(text));
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Polls `read` until it returns a value other than null, or fails once `timeoutMs` has passed. */
export async function waitFor<T>(
  what: string,
  timeoutMs: number,
  read: () => Promise<T | null> | T | null,
  intervalMs = 1000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out after ${String(timeoutMs)}ms waiting for ${what}`);
    await sleep(intervalMs);
  }
}

/** The first non-comment line of an HLS playlist: a rendition or segment URI. */
export function firstUri(playlist: string): string {
  const line = playlist.split("\n").find((candidate) => candidate.trim() !== "" && !candidate.startsWith("#"));
  if (line === undefined) throw new Error(`playlist has no URI:\n${playlist}`);
  return line.trim();
}
