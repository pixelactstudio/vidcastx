import { env } from "@server/env";
import { errors, jwtVerify, SignJWT } from "jose";

const ISSUER = "vidcastx-api";
/** Audience of M2M tokens: they are only valid for the `/internal` endpoints. */
const AUDIENCE = "vidcastx-internal";
const ALGORITHM = "HS256";
const WORKER_ROLE = "internal-worker";

export const M2M_TOKEN_TTL_SECONDS = 3600;

const secret = new TextEncoder().encode(env.JWT_SECRET);

/** Mint a bearer token for an authenticated worker (`machine` is its client ID). */
export async function signM2MToken(machine: string): Promise<string> {
  return new SignJWT({ role: WORKER_ROLE, machine })
    .setProtectedHeader({ alg: ALGORITHM })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${String(M2M_TOKEN_TTL_SECONDS)}s`)
    .sign(secret);
}

/** The worker a token was minted for, or null for anything we did not issue for `/internal`. */
export async function verifyM2MToken(token: string): Promise<{ machine: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    const { role, machine } = payload;
    if (role !== WORKER_ROLE || typeof machine !== "string") return null;
    return { machine };
  } catch (error) {
    // Bad, expired or foreign tokens are an expected client error, not a fault.
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
