import { describe, expect, it } from "vitest";

import { domainAllowed, emailDomain, emailDomainAllowed, normalizeDomains } from "../src/sign-in-policy";

describe("sign-up domains (CFGP-12)", () => {
  it("reads the domain of an address in lower case", () => {
    expect(emailDomain("Ada@Example.COM")).toBe("example.com");
    expect(emailDomain("no-at-sign")).toBe("");
  });

  it("normalizes the configured list", () => {
    expect(normalizeDomains([" @Example.com", "example.com", "", "*.Corp.example"])).toEqual([
      "example.com",
      "*.corp.example",
    ]);
  });

  it("matches a domain exactly, or a wildcard and its subdomains", () => {
    expect(domainAllowed("example.com", ["example.com"])).toBe(true);
    expect(domainAllowed("sub.example.com", ["example.com"])).toBe(false);
    expect(domainAllowed("corp.example", ["*.corp.example"])).toBe(true);
    expect(domainAllowed("eu.corp.example", ["*.corp.example"])).toBe(true);
    expect(domainAllowed("evilcorp.example", ["*.corp.example"])).toBe(false);
  });

  it("lets anyone in when no domain is configured", () => {
    expect(emailDomainAllowed({ allowedDomains: [] }, "anyone@anywhere.dev")).toBe(true);
    expect(emailDomainAllowed({ allowedDomains: ["example.com"] }, "ada@example.com")).toBe(true);
    expect(emailDomainAllowed({ allowedDomains: ["example.com"] }, "eve@example.org")).toBe(false);
  });
});
