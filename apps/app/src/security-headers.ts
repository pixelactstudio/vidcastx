/**
 * Security headers for every response of the web app's production server (`node-server.ts`).
 * Kept beside it, outside the Vite build, because that server runs as plain Node.
 *
 * The CSP is a baseline the app passes as it is today: TanStack Start inlines its hydration
 * scripts, players load media and posters from the API, the bucket or a CDN on any host, and hls.js
 * starts workers from blob URLs. What it does enforce: nothing frames the dashboard but itself,
 * no plugins, no `<base>` hijack, forms post only to this origin. A route that sets its own CSP
 * (the embed, `frame-ancestors *`) keeps its directives; the baseline fills in the rest.
 */
const BASELINE_CSP: readonly (readonly [string, string])[] = [
  ["default-src", "'self'"],
  ["script-src", "'self' 'unsafe-inline'"],
  ["style-src", "'self' 'unsafe-inline'"],
  ["img-src", "'self' data: blob: http: https:"],
  ["media-src", "'self' blob: http: https:"],
  ["font-src", "'self' data:"],
  ["connect-src", "'self' http: https: ws: wss:"],
  ["worker-src", "'self' blob:"],
  ["frame-src", "'self'"],
  ["frame-ancestors", "'self'"],
  ["object-src", "'none'"],
  ["base-uri", "'self'"],
  ["form-action", "'self'"],
];

/** `existing` (a route's own policy) with every baseline directive it does not set appended. */
export function mergeContentSecurityPolicy(existing: string | null | undefined): string {
  const own = (existing ?? "")
    .split(";")
    .map((directive) => directive.trim())
    .filter(Boolean);
  const named = new Set(own.map((directive) => directive.split(/\s+/)[0]?.toLowerCase()));
  const added = BASELINE_CSP.filter(([name]) => !named.has(name)).map(([name, value]) => `${name} ${value}`);
  return [...own, ...added].join("; ");
}

/**
 * The headers to set on a response, given the ones it already has. `https`: the request reached
 * us over https (directly or as the proxy's `X-Forwarded-Proto`), the only case HSTS is sent in.
 */
export function securityHeaders(existing: Headers, https: boolean): Record<string, string> {
  const csp = mergeContentSecurityPolicy(existing.get("content-security-policy"));
  const framedBySelfOnly = /(?:^|;\s*)frame-ancestors 'self'(?:;|$)/.test(csp);
  return {
    "content-security-policy": csp,
    "x-content-type-options": "nosniff",
    "referrer-policy": existing.get("referrer-policy") ?? "strict-origin-when-cross-origin",
    // Older browsers ignore frame-ancestors; the embed, which any site may frame, must not get it.
    ...(framedBySelfOnly ? { "x-frame-options": "SAMEORIGIN" } : {}),
    ...(https ? { "strict-transport-security": "max-age=31536000" } : {}),
  };
}
