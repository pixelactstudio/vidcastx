import { env } from "../env";
import { requestCountry, resolveClientIp } from "../modules/internal/client-ip";

/**
 * The header Better Auth reads the client's address from (`ipAddressHeaders`).
 * Only the API writes it: whatever a client sends under this name is dropped.
 */
export const AUTH_CLIENT_IP_HEADER = "x-vidcastx-client-ip";

/** The header Better Auth's session hook reads the client's country from; only the API writes it. */
export const AUTH_CLIENT_COUNTRY_HEADER = "x-vidcastx-client-country";

interface IncomingRequest {
  request: Request;
  /** The runtime's server, which knows the TCP peer; null under `app.handle()`. */
  server: { requestIP: (request: Request) => { address: string } | null } | null;
}

/**
 * Write the client's address, resolved like every other rate limit in the API
 * (`TRUST_PROXY`, `TRUSTED_PROXIES`, `CLIENT_IP_HEADER`), into `AUTH_CLIENT_IP_HEADER`. Better Auth would otherwise
 * key its sign-in limits on a single-value `X-Forwarded-For` the client
 * chooses, so a new random value per request would get a fresh bucket each time.
 * The country (`CLIENT_COUNTRY_HEADER`) goes into `AUTH_CLIENT_COUNTRY_HEADER` the same way.
 */
export function stampAuthClientIp({ request, server }: IncomingRequest, trustProxy = env.TRUST_PROXY): void {
  request.headers.delete(AUTH_CLIENT_IP_HEADER);
  request.headers.delete(AUTH_CLIENT_COUNTRY_HEADER);
  const country = requestCountry({ request, server });
  if (country) request.headers.set(AUTH_CLIENT_COUNTRY_HEADER, country);
  const ip = resolveClientIp({
    socketIp: server?.requestIP(request)?.address,
    forwardedFor: request.headers.get("x-forwarded-for"),
    realIp: request.headers.get("x-real-ip"),
    headerIp: env.CLIENT_IP_HEADER ? request.headers.get(env.CLIENT_IP_HEADER) : undefined,
    trustProxy,
  });
  // Without a known address Better Auth falls back to one shared bucket.
  if (ip !== "unknown") request.headers.set(AUTH_CLIENT_IP_HEADER, ip);
}
