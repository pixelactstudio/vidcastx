import type { JWTVerifyGetKey } from "jose";
import { checkWebhookUrl } from "@server/webhooks/url-guard";
import { webhookSettings } from "@server/webhooks/settings";
import { createLocalJWKSet } from "jose";
import { z } from "zod";

import { redis } from "@vidcastx/redis";

/** How long a platform's keys are kept before they are fetched again. */
const CACHE_SECONDS = 600;
const MAX_JWKS_BYTES = 200_000;
const FETCH_TIMEOUT_MS = 5000;

const Jwks = z.object({ keys: z.array(z.looseObject({ kty: z.string() })) });

/** A platform's keys could not be read. The message is safe to show. */
export class PlatformKeysError extends Error {
  override readonly name = "PlatformKeysError";
}

export function jwksCacheKey(jwksUrl: string): string {
  return `lti:jwks:${jwksUrl}`;
}

async function fetchJwks(jwksUrl: string): Promise<string> {
  const check = await checkWebhookUrl(jwksUrl, { allowPrivate: webhookSettings.allowPrivateUrls });
  if (!check.ok) throw new PlatformKeysError(`The platform's key URL is refused: ${check.error}`);
  const response = await fetch(jwksUrl, { redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new PlatformKeysError(`The platform's keys answered ${String(response.status)}`);
  const text = await response.text();
  if (text.length > MAX_JWKS_BYTES) throw new PlatformKeysError("The platform's key set is too large");
  return text;
}

function parseJwks(text: string): z.infer<typeof Jwks> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) throw new PlatformKeysError("The platform's key set is not JSON");
    throw error;
  }
  const parsed = Jwks.safeParse(value);
  if (!parsed.success) throw new PlatformKeysError("The platform's key set is not a JWK set");
  return parsed.data;
}

/**
 * The keys a platform signs its launches with (MKT-26), from its JWKS URL.
 * Fetched through the same guard as webhooks (no private addresses unless
 * allowed) and kept 10 minutes in Redis.
 */
export async function platformKeys(jwksUrl: string): Promise<JWTVerifyGetKey> {
  const key = jwksCacheKey(jwksUrl);
  let text = await redis.get(key);
  if (text === null) {
    text = await fetchJwks(jwksUrl);
    await redis.set(key, text, "EX", CACHE_SECONDS);
  }
  return createLocalJWKSet(parseJwks(text));
}
