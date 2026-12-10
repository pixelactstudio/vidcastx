import { inRanges, isCidrList, parseCidr, parseCidrList, parseIp } from "@server/lib/cidr";
import { resolveClientIp } from "@server/modules/internal/client-ip";
import { describe, expect, it } from "vitest";

describe("CIDR ranges (CFGP-16)", () => {
  it("matches IPv4 and IPv6 ranges and single addresses", () => {
    const ranges = parseCidrList("10.0.0.0/8, 172.16.0.0/12, 2001:db8::/32, 127.0.0.1");

    expect(inRanges("10.200.3.4", ranges)).toBe(true);
    expect(inRanges("172.31.255.255", ranges)).toBe(true);
    expect(inRanges("172.32.0.1", ranges)).toBe(false);
    expect(inRanges("2001:db8:1::5", ranges)).toBe(true);
    expect(inRanges("2001:db9::1", ranges)).toBe(false);
    expect(inRanges("127.0.0.1", ranges)).toBe(true);
    expect(inRanges("127.0.0.2", ranges)).toBe(false);
  });

  it("reads IPv4-mapped IPv6 addresses as IPv4", () => {
    expect(inRanges("::ffff:10.1.2.3", parseCidrList("10.0.0.0/8"))).toBe(true);
    expect(parseIp("::ffff:10.1.2.3")).toEqual({ version: 4, value: 0x0a_01_02_03n });
  });

  it("refuses what is not an address or a range", () => {
    expect(parseCidr("10.0.0.0/33")).toBeNull();
    expect(parseCidr("300.1.1.1")).toBeNull();
    expect(parseCidr("1::2::3")).toBeNull();
    expect(parseCidr("example.com")).toBeNull();
    expect(isCidrList("10.0.0.0/8,nope")).toBe(false);
    expect(isCidrList("10.0.0.0/8, ::1")).toBe(true);
    expect(() => parseCidrList("10.0.0.0/8,nope")).toThrow(/nope/);
    expect(inRanges("not an ip", parseCidrList("0.0.0.0/0"))).toBe(false);
  });
});

describe("resolveClientIp with TRUSTED_PROXIES (CFGP-16)", () => {
  const trustedProxies = parseCidrList("172.16.0.0/12, 173.245.48.0/20");

  it("walks X-Forwarded-For past every trusted hop (CDN → proxy → API)", () => {
    const ip = resolveClientIp({
      socketIp: "172.18.0.5",
      forwardedFor: "6.6.6.6, 198.51.100.7, 173.245.49.1",
      trustProxy: false,
      trustedProxies,
    });

    expect(ip).toBe("198.51.100.7");
  });

  it("ignores forwarding headers from a peer outside the ranges", () => {
    const ip = resolveClientIp({
      socketIp: "203.0.113.50",
      forwardedFor: "1.2.3.4",
      headerIp: "5.6.7.8",
      trustProxy: false,
      trustedProxies,
    });

    expect(ip).toBe("203.0.113.50");
  });

  it("prefers CLIENT_IP_HEADER from a trusted peer", () => {
    const ip = resolveClientIp({
      socketIp: "172.18.0.5",
      forwardedFor: "173.245.49.1",
      headerIp: "198.51.100.9",
      trustProxy: false,
      trustedProxies,
    });

    expect(ip).toBe("198.51.100.9");
  });

  it("falls back to the leftmost hop, X-Real-IP, then the socket when every hop is trusted", () => {
    expect(
      resolveClientIp({ socketIp: "172.18.0.5", forwardedFor: "172.18.0.9", trustProxy: false, trustedProxies }),
    ).toBe("172.18.0.9");
    expect(
      resolveClientIp({ socketIp: "172.18.0.5", realIp: "198.51.100.1", trustProxy: false, trustedProxies }),
    ).toBe("198.51.100.1");
    expect(resolveClientIp({ socketIp: "172.18.0.5", trustProxy: false, trustedProxies })).toBe("172.18.0.5");
    expect(resolveClientIp({ socketIp: undefined, trustProxy: false, trustedProxies })).toBe("unknown");
  });

  it("reads CLIENT_IP_HEADER before X-Forwarded-For with TRUST_PROXY", () => {
    expect(
      resolveClientIp({ socketIp: "10.0.0.1", forwardedFor: "1.1.1.1", headerIp: "198.51.100.3", trustProxy: true }),
    ).toBe("198.51.100.3");
  });
});
