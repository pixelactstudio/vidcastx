import type { Cidr } from "@server/lib/cidr";
import { env } from "@server/env";
import { inRanges, parseCidrList } from "@server/lib/cidr";

interface ClientIpInput {
  /** Address of the TCP peer (`server.requestIP`), when the runtime knows it. */
  socketIp?: string | undefined;
  forwardedFor?: string | null | undefined;
  realIp?: string | null | undefined;
  /** The value of CLIENT_IP_HEADER (such as `CF-Connecting-IP`), read only from a trusted peer. */
  headerIp?: string | null | undefined;
  /** TRUST_PROXY: the peer is our own proxy, whatever its address; it appended the last `X-Forwarded-For` hop. */
  trustProxy: boolean;
  /** TRUSTED_PROXIES: the ranges our proxies (and CDNs) send from. Default: the setting. */
  trustedProxies?: readonly Cidr[];
}

/** TRUSTED_PROXIES, parsed once (env.ts has already checked every entry). */
const configuredProxies: readonly Cidr[] = parseCidrList(env.TRUSTED_PROXIES);

function firstEntry(value: string | null | undefined): string | undefined {
  const trimmed = value?.split(",")[0]?.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** Walks `X-Forwarded-For` from the right past our own proxies: the first address that is not one is the client. */
function walkForwardedFor(forwardedFor: string | null | undefined, proxies: readonly Cidr[]): string | undefined {
  const hops = (forwardedFor ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return hops.findLast((hop) => !inRanges(hop, proxies)) ?? hops[0];
}

/**
 * The address to rate-limit on. Forwarding headers are client-controlled, so they are read only
 * when the peer is one of ours:
 * - TRUSTED_PROXIES set: only a peer inside those ranges is believed. Then CLIENT_IP_HEADER if
 *   it is set and present, else `X-Forwarded-For` walked right to left past every trusted hop
 *   (Cloudflare → Caddy → API finds the viewer, not a Cloudflare edge).
 * - TRUST_PROXY=true (any peer is our proxy): CLIENT_IP_HEADER, else the last `X-Forwarded-For`
 *   entry (the one our proxy appended, never the spoofable first one), else `X-Real-IP`.
 * - Neither: the socket address.
 */
export function resolveClientIp(input: ClientIpInput): string {
  const { socketIp, forwardedFor, realIp, headerIp, trustProxy } = input;
  const proxies = input.trustedProxies ?? configuredProxies;
  if (proxies.length > 0) {
    if (!socketIp || !inRanges(socketIp, proxies)) return socketIp ?? "unknown";
    return firstEntry(headerIp) ?? walkForwardedFor(forwardedFor, proxies) ?? firstEntry(realIp) ?? socketIp;
  }
  if (trustProxy) {
    const lastHop = forwardedFor
      ?.split(",")
      .map((part) => part.trim())
      .findLast(Boolean);
    const forwarded = firstEntry(headerIp) ?? lastHop ?? realIp?.trim();
    if (forwarded) return forwarded;
  }
  return socketIp ?? "unknown";
}

interface IncomingRequest {
  request: Request;
  /** The runtime's server, which knows the TCP peer; null under `app.handle()`. */
  server: { requestIP: (request: Request) => { address: string } | null } | null;
}

/** The client address of a request, with the API's settings (TRUSTED_PROXIES, TRUST_PROXY, CLIENT_IP_HEADER). */
export function requestClientIp({ request, server }: IncomingRequest): string {
  return resolveClientIp({
    socketIp: server?.requestIP(request)?.address,
    forwardedFor: request.headers.get("x-forwarded-for"),
    realIp: request.headers.get("x-real-ip"),
    headerIp: env.CLIENT_IP_HEADER ? request.headers.get(env.CLIENT_IP_HEADER) : undefined,
    trustProxy: env.TRUST_PROXY,
  });
}

/** Codes that are no country: unknown, Tor. */
const NO_COUNTRY = new Set(["XX", "T1"]);

/**
 * The viewer's country as the proxy or CDN in front of the API names it
 * (`CLIENT_COUNTRY_HEADER`, such as `CF-IPCountry`): two upper-case letters,
 * or null. Read only from a trusted peer, like the address headers.
 */
export function requestCountry({ request, server }: IncomingRequest): string | null {
  if (!env.CLIENT_COUNTRY_HEADER) return null;
  const socketIp = server?.requestIP(request)?.address;
  const trusted =
    configuredProxies.length > 0 ? socketIp !== undefined && inRanges(socketIp, configuredProxies) : env.TRUST_PROXY;
  if (!trusted) return null;
  const country = request.headers.get(env.CLIENT_COUNTRY_HEADER)?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(country) && !NO_COUNTRY.has(country) ? country : null;
}
