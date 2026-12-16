import type { JWK } from "jose";
import { openSecret, sealSecret } from "@server/webhooks/secret-store";
import { exportJWK, generateKeyPair, importJWK } from "jose";

/** The algorithm of the tool's keys, which every LTI 1.3 platform accepts. */
export const TOOL_ALGORITHM = "RS256";

/** A new key pair for one platform, ready to store: the private half sealed to the platform's id. */
export async function newToolKeys(platformId: string): Promise<{ publicKey: string; privateKey: string }> {
  const { publicKey, privateKey } = await generateKeyPair(TOOL_ALGORITHM, { extractable: true });
  const publicJwk: JWK = { ...(await exportJWK(publicKey)), kid: platformId, alg: TOOL_ALGORITHM, use: "sig" };
  const privateJwk = await exportJWK(privateKey);
  return { publicKey: JSON.stringify(publicJwk), privateKey: sealSecret(JSON.stringify(privateJwk), platformId) };
}

/** A key the tool stored, public or opened private, as a JWK. */
export function storedJwk(stored: string): JWK {
  const value: unknown = JSON.parse(stored);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("A stored LTI tool key is not a JWK");
  }
  return { ...value };
}

/** The key that signs the tool's messages to a platform. */
export async function toolSigningKey(platformId: string, storedPrivateKey: string) {
  const jwk = storedJwk(openSecret(storedPrivateKey, platformId));
  return importJWK(jwk, TOOL_ALGORITHM);
}
