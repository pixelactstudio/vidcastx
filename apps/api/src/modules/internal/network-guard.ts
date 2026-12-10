import { isIP } from "node:net";

import { env } from "../../env";
import { isPrivateAddress } from "../../webhooks/url-guard";

/** An IPv4 address written as IPv6 (`::ffff:10.0.0.5`), as dual-stack sockets report it. */
const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

/**
 * Whether an address is on a private network (loopback, RFC 1918,
 * carrier-grade NAT such as Tailscale, IPv6 unique local or link-local).
 * Anything that is not an IP address counts as public.
 */
export function isPrivateCaller(address: string): boolean {
  const unmapped = MAPPED_IPV4.exec(address)?.[1] ?? address;
  return isIP(unmapped) !== 0 && isPrivateAddress(unmapped);
}

/** Every address a request says it was forwarded for (`X-Forwarded-For`, `X-Real-IP`, `CLIENT_IP_HEADER`). */
function forwardedAddresses(request: Request): string[] {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",") ?? [];
  const single = [
    request.headers.get("x-real-ip"),
    env.CLIENT_IP_HEADER ? request.headers.get(env.CLIENT_IP_HEADER) : null,
  ];
  return [...forwardedFor, ...single.filter((value) => value !== null)].map((part) => part.trim());
}

/**
 * Whether to serve an `/api/internal` request when only private networks may
 * call it. The socket address must be private, and so must every forwarding
 * header: a reverse proxy on the same private network that forwards an
 * internet client is refused without any proxy setting, and the workers and
 * MediaMTX, which call the API directly, send no such header. A missing
 * socket address (in-process tests; Bun always has one) counts as private.
 */
export function internalCallerAllowed(request: Request, socketIp: string | undefined): boolean {
  const hops = [...(socketIp === undefined ? [] : [socketIp]), ...forwardedAddresses(request)];
  return hops.every((hop) => isPrivateCaller(hop));
}

/** The part of Bun's server the guard needs: the socket address of a request. */
interface PeerLookup {
  requestIP: (request: Request) => { address: string } | null;
}

/**
 * `onRequest` hook (see `app.ts`): answer 403 to an `/api/internal` call from
 * a public address while INTERNAL_PRIVATE_ONLY is on (the default). Runs
 * before routing, so it covers every internal route: worker tokens and
 * reports, and MediaMTX's hooks.
 */
export function refusePublicInternalCalls({
  request,
  server,
}: {
  request: Request;
  server: PeerLookup | null;
}): Response | undefined {
  if (!env.INTERNAL_PRIVATE_ONLY) return undefined;
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/internal/")) return undefined;
  const socketIp = server?.requestIP(request)?.address;
  if (internalCallerAllowed(request, socketIp)) return undefined;
  console.warn(`[internal] Refused ${pathname} from a public address (socket ${socketIp ?? "unknown"})`);
  return Response.json({ error: "Internal endpoints only answer private networks" }, { status: 403 });
}
