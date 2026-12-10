import { hashPassword, verifyPassword } from "@server/lib/password-hash";
import {
  hostMatches,
  invalidIpRule,
  isDomainPattern,
  NETWORK_REFUSED,
  normalizeDomains,
  normalizeIpRules,
  playbackRefusal,
  requestSite,
  SITE_REFUSED,
} from "@server/modules/v1/viewer-access/rules";
import { describe, expect, it } from "vitest";

const OPEN = { embedDomains: [], ipAllowList: [], ipDenyList: [] };
const OWN = ["app.vidcastx.test", "api.vidcastx.test"];

describe("embed domain lists (MKT-03)", () => {
  it("accepts host names and subdomain wildcards, nothing with a scheme, port or path", () => {
    for (const entry of ["example.com", "*.example.com", "localhost", "a-b.c.example.co.uk", "Example.COM."]) {
      expect(isDomainPattern(entry)).toBe(true);
    }
    for (const entry of ["https://example.com", "example.com/page", "example.com:8080", "*example.com", "-a.com", ""]) {
      expect(isDomainPattern(entry)).toBe(false);
    }
  });

  it("stores them lower case, without a trailing dot, once each", () => {
    expect(normalizeDomains([" Example.COM. ", "example.com", "*.Acme.io", ""])).toEqual(["example.com", "*.acme.io"]);
  });

  it("matches a wildcard's subdomains but not its apex", () => {
    expect(hostMatches("example.com", "example.com")).toBe(true);
    expect(hostMatches("WWW.example.com", "*.example.com")).toBe(true);
    expect(hostMatches("a.b.example.com", "*.example.com")).toBe(true);
    expect(hostMatches("example.com", "*.example.com")).toBe(false);
    expect(hostMatches("badexample.com", "*.example.com")).toBe(false);
    expect(hostMatches("www.example.com", "example.com")).toBe(false);
  });
});

describe("address lists (MKT-06)", () => {
  it("names the first entry that is not an address or range", () => {
    expect(invalidIpRule(["10.0.0.0/8", "2001:db8::/32", "203.0.113.7"])).toBeNull();
    expect(invalidIpRule(["10.0.0.0/8", "office", "nope"])).toBe("office");
  });

  it("stores them trimmed, once each", () => {
    expect(normalizeIpRules([" 10.0.0.1 ", "10.0.0.1", ""])).toEqual(["10.0.0.1"]);
  });
});

describe("requestSite", () => {
  it("reads the Origin, else the Referer, as a lower-case host name", () => {
    expect(requestSite(new Headers({ origin: "https://Shop.Example.com" }))).toBe("shop.example.com");
    expect(requestSite(new Headers({ referer: "https://blog.example.com/post?x=1" }))).toBe("blog.example.com");
    expect(requestSite(new Headers({ origin: "null", referer: "https://a.example/" }))).toBe("a.example");
    expect(requestSite(new Headers())).toBeNull();
  });
});

describe("playbackRefusal", () => {
  it("lets anyone play when nothing is restricted", () => {
    expect(playbackRefusal(OPEN, { ip: "198.51.100.1", site: "anything.example" }, OWN)).toBeNull();
  });

  it("refuses a blocked network, even one the allow list includes", () => {
    const rules = { ...OPEN, ipAllowList: ["10.0.0.0/8"], ipDenyList: ["10.0.0.7"] };
    expect(playbackRefusal(rules, { ip: "10.0.0.7", site: null }, OWN)).toBe(NETWORK_REFUSED);
    expect(playbackRefusal(rules, { ip: "10.0.0.8", site: null }, OWN)).toBeNull();
  });

  it("refuses a network outside the allow list, and an address it cannot read", () => {
    const rules = { ...OPEN, ipAllowList: ["203.0.113.0/24"] };
    expect(playbackRefusal(rules, { ip: "198.51.100.1", site: null }, OWN)).toBe(NETWORK_REFUSED);
    expect(playbackRefusal(rules, { ip: "unknown", site: null }, OWN)).toBe(NETWORK_REFUSED);
    expect(playbackRefusal(rules, { ip: "203.0.113.9", site: null }, OWN)).toBeNull();
  });

  it("lets only the listed sites play, plus this install's own pages and requests that name no site", () => {
    const rules = { ...OPEN, embedDomains: ["course.example.com", "*.partner.example"] };
    const play = (site: string | null) => playbackRefusal(rules, { ip: "198.51.100.1", site }, OWN);
    expect(play("course.example.com")).toBeNull();
    expect(play("www.partner.example")).toBeNull();
    expect(play("app.vidcastx.test")).toBeNull();
    expect(play(null)).toBeNull();
    expect(play("pirate.example")).toBe(SITE_REFUSED);
    expect(play("partner.example")).toBe(SITE_REFUSED);
  });
});

describe("viewing passwords (MKT-17)", () => {
  it("verifies the right password and refuses a wrong one", async () => {
    const stored = await hashPassword("open sesame");
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(stored).not.toContain("open sesame");
    expect(await verifyPassword("open sesame", stored)).toBe(true);
    expect(await verifyPassword("open sesame ", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("refuses a stored value that is not one of its hashes", async () => {
    expect(await verifyPassword("x", "plain-text")).toBe(false);
    expect(await verifyPassword("x", "scrypt$99999999999$8$1$c2FsdA$a2V5")).toBe(false);
    expect(await verifyPassword("x", "scrypt$16384$8$1$c2FsdA")).toBe(false);
  });
});
