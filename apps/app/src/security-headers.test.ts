import { describe, expect, it } from "vitest";

import { mergeContentSecurityPolicy, securityHeaders } from "./security-headers.ts";

describe("web app security headers (OPS-04)", () => {
  it("refuses framing by other sites on the dashboard and sends nosniff and a referrer policy", () => {
    const headers = securityHeaders(new Headers(), false);

    expect(headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("keeps the embed's own frame-ancestors and adds the rest of the baseline", () => {
    const headers = securityHeaders(new Headers({ "content-security-policy": "frame-ancestors *" }), false);
    const csp = headers["content-security-policy"] ?? "";

    expect(csp.startsWith("frame-ancestors *;")).toBe(true);
    expect(csp).not.toContain("frame-ancestors 'self'");
    expect(csp).toContain("default-src 'self'");
    expect(headers["x-frame-options"]).toBeUndefined();
  });

  it("sends HSTS only over https", () => {
    expect(securityHeaders(new Headers(), true)["strict-transport-security"]).toBe("max-age=31536000");
    expect(securityHeaders(new Headers(), false)["strict-transport-security"]).toBeUndefined();
  });

  it("keeps a referrer policy the route chose", () => {
    const headers = securityHeaders(new Headers({ "referrer-policy": "no-referrer" }), false);
    expect(headers["referrer-policy"]).toBe("no-referrer");
  });

  it("allows the inline hydration scripts and media from any host", () => {
    const csp = mergeContentSecurityPolicy(undefined);
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("media-src 'self' blob: http: https:");
  });
});
