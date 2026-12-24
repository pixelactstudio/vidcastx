import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook signatures, Stripe-style. Every delivery carries
 *
 *   Vidcastx-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
 *
 * Receivers recompute the HMAC over the raw request body and reject stale
 * timestamps to stop replays. `verifyWebhookSignature` is the reference
 * implementation the docs point to.
 */
export const SIGNATURE_HEADER = "Vidcastx-Signature";
export const DEFAULT_TOLERANCE_SECONDS = 300;

function hmacHex(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret)
    .update(`${String(timestamp)}.${body}`)
    .digest("hex");
}

/**
 * The `Vidcastx-Signature` header value for `body` sent at `now`. With
 * several secrets (during a rotation's overlap window) the header carries
 * one `v1=` per secret, and a receiver holding either one verifies it.
 */
export function signWebhookPayload(secrets: string | readonly string[], body: string, now: Date = new Date()): string {
  const timestamp = Math.floor(now.getTime() / 1000);
  const signatures = (typeof secrets === "string" ? [secrets] : secrets).map(
    (secret) => `v1=${hmacHex(secret, timestamp, body)}`,
  );
  return [`t=${String(timestamp)}`, ...signatures].join(",");
}

function parseHeader(header: string): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.split("=", 2).map((s) => s.trim());
    if (key === "t" && value && /^\d+$/.test(value)) timestamp = Number(value);
    if (key === "v1" && value && /^[0-9a-f]{64}$/.test(value)) signatures.push(value);
  }
  return timestamp === null || signatures.length === 0 ? null : { timestamp, signatures };
}

/**
 * True when `header` holds a valid signature of `body` made with `secret`
 * no more than `toleranceSeconds` away from `now`. Pass the raw body
 * exactly as received — re-serialised JSON will not match.
 */
export function verifyWebhookSignature(input: {
  secret: string;
  body: string;
  header: string;
  now?: Date;
  toleranceSeconds?: number;
}): boolean {
  const parsed = parseHeader(input.header);
  if (!parsed) return false;

  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (Math.abs(nowSeconds - parsed.timestamp) > (input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS)) return false;

  const expected = Buffer.from(hmacHex(input.secret, parsed.timestamp, input.body), "hex");
  return parsed.signatures.some((candidate) => timingSafeEqual(expected, Buffer.from(candidate, "hex")));
}
