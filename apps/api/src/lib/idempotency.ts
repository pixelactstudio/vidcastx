import { createHash, randomUUID } from "node:crypto";
import { env } from "@server/env";
import { decryptStreamKey, encryptStreamKey, parseEncryptionKey } from "@server/live/simulcast-crypto";
import { z } from "zod";

import { requestRedis } from "@vidcastx/redis";

/**
 * Idempotency keys on create endpoints (API-21). A client that sends `Idempotency-Key` and retries
 * after a timeout gets the first response back instead of a second video, upload or webhook.
 *
 * Keys are per organization and kept for `IDEMPOTENCY_TTL_SECONDS`. The first request claims the key
 * (`pending`), and its successful response is stored (`done`). A retry with the same request replays
 * it; the same key on a different request (another body or another endpoint) is refused. A request
 * that fails releases the key, so the retry runs again.
 *
 * A stored response can hold a secret (a new API key, a webhook's signing secret, a stream key): with
 * `DATA_ENCRYPTION_KEY` set it is kept AES-256-GCM encrypted, bound to its Redis key.
 */

/** How long a stored response is replayed. */
export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

/** How long a claim may wait for its request to finish; a retry meanwhile is told to wait (409). */
const PENDING_TTL_SECONDS = 60;

/** The header clients send, as Stripe and Mux name it. */
export const IDEMPOTENCY_HEADER = "idempotency-key";

/** Set on a replayed response, so a client can tell it did not run again. */
export const REPLAYED_HEADER = "idempotent-replayed";

/** 1 to 255 visible ASCII characters: a UUID, a ULID or the caller's own job ID all fit. */
const KEY_PATTERN = /^[!-~]{1,255}$/;

export function isValidIdempotencyKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

const Stored = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending"), fingerprint: z.string(), claim: z.string() }),
  z.object({ state: z.literal("done"), fingerprint: z.string(), status: z.number().int(), body: z.string() }),
]);

/** A claimed key, to store the response under or release. */
export interface IdempotencyClaim {
  redisKey: string;
  fingerprint: string;
  /** Tells this claim from a later one on the same key, so a slow request never releases another's. */
  claim: string;
}

export type ClaimResult =
  | { kind: "claimed"; claim: IdempotencyClaim }
  | { kind: "replay"; status: number; body: string }
  | { kind: "mismatch" }
  | { kind: "in_progress" };

function redisKeyFor(orgId: string, key: string): string {
  // Hashed: the client chooses the key, so its length and characters stay out of Redis key names.
  return `idempotency:${orgId}:${createHash("sha256").update(key).digest("base64url")}`;
}

/** JSON with object keys sorted, so the same body in another key order is the same request. */
function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      // Keys of one object are unique, so the order is total.
      .toSorted(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** What makes two requests the same: the method, the path and the body. */
export function requestFingerprint(method: string, pathname: string, body: unknown): string {
  return createHash("sha256")
    .update(`${method.toUpperCase()} ${pathname}\n${canonicalJson(body)}`)
    .digest("base64url");
}

/** Encrypted bodies start with this; a JSON body never does. */
const SEALED_PREFIX = "v1.";

function encryptionKey(): Buffer | null {
  return env.DATA_ENCRYPTION_KEY ? parseEncryptionKey(env.DATA_ENCRYPTION_KEY) : null;
}

function sealBody(body: string, redisKey: string): string {
  const key = encryptionKey();
  return key ? encryptStreamKey(body, key, redisKey) : body;
}

/** The stored body, or null when it is encrypted and the key is no longer configured. */
function openBody(stored: string, redisKey: string): string | null {
  if (!stored.startsWith(SEALED_PREFIX)) return stored;
  const key = encryptionKey();
  return key ? decryptStreamKey(stored, key, redisKey) : null;
}

function parseStored(raw: string): z.infer<typeof Stored> | null {
  const value: unknown = JSON.parse(raw);
  const parsed = Stored.safeParse(value);
  if (!parsed.success) {
    console.warn("[idempotency] Ignoring a stored key of an unexpected shape", parsed.error);
    return null;
  }
  return parsed.data;
}

/** Claim `key` for this request, or say what to answer instead. */
export async function claimIdempotencyKey(orgId: string, key: string, fingerprint: string): Promise<ClaimResult> {
  const redisKey = redisKeyFor(orgId, key);
  const claim = randomUUID();
  const pending = JSON.stringify({ state: "pending", fingerprint, claim });

  // Twice: a stored key can expire between the failed SET and the GET.
  for (let attempt = 0; attempt < 2; attempt++) {
    const set = await requestRedis.set(redisKey, pending, "EX", PENDING_TTL_SECONDS, "NX");
    if (set === "OK") return { kind: "claimed", claim: { redisKey, fingerprint, claim } };

    const raw = await requestRedis.get(redisKey);
    if (raw === null) continue;
    const stored = parseStored(raw);
    const body = stored?.state === "done" ? openBody(stored.body, redisKey) : null;
    if (!stored || (stored.state === "done" && body === null)) {
      // Unreadable: forget it and claim the key afresh.
      await requestRedis.del(redisKey);
      continue;
    }
    if (stored.fingerprint !== fingerprint) return { kind: "mismatch" };
    if (stored.state === "pending" || body === null) return { kind: "in_progress" };
    return { kind: "replay", status: stored.status, body };
  }
  return { kind: "in_progress" };
}

/** Keep the successful response of a claimed key for `IDEMPOTENCY_TTL_SECONDS`. */
export async function storeIdempotentResponse(claim: IdempotencyClaim, status: number, body: string): Promise<void> {
  const done = JSON.stringify({
    state: "done",
    fingerprint: claim.fingerprint,
    status,
    body: sealBody(body, claim.redisKey),
  });
  await requestRedis.set(claim.redisKey, done, "EX", IDEMPOTENCY_TTL_SECONDS);
}

/** Delete KEYS[1] only while it still holds this exact pending claim (ARGV[1]). */
const RELEASE_IF_PENDING = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0`;

/** Give the key back after a request that did not succeed, so the client's retry runs again. */
export async function releaseIdempotencyKey(claim: IdempotencyClaim): Promise<void> {
  const pending = JSON.stringify({ state: "pending", fingerprint: claim.fingerprint, claim: claim.claim });
  await requestRedis.eval(RELEASE_IF_PENDING, 1, claim.redisKey, pending);
}
