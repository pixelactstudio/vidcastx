interface ClientIpInput {
  /** Address of the TCP peer (`server.requestIP`), when the runtime knows it. */
  socketIp?: string | undefined;
  forwardedFor?: string | null | undefined;
  realIp?: string | null | undefined;
  /** Only true when a reverse proxy we control sets the forwarding headers. */
  trustProxy: boolean;
}

/**
 * The address to rate-limit on. Forwarding headers are client-controlled, so
 * they are ignored unless `trustProxy` says our own proxy writes them; then the
 * last `X-Forwarded-For` entry (the one our proxy appended) is used, never the
 * spoofable first one.
 */
export function resolveClientIp({ socketIp, forwardedFor, realIp, trustProxy }: ClientIpInput): string {
  if (trustProxy) {
    const lastHop = forwardedFor
      ?.split(",")
      .map((part) => part.trim())
      .findLast(Boolean);
    const forwarded = lastHop ?? realIp?.trim();
    if (forwarded) return forwarded;
  }
  return socketIp ?? "unknown";
}
