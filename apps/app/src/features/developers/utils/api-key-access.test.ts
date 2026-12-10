import { describe, expect, it } from "vitest";

import { accessFromScopes, describeScopes, expiryFrom, noAccess, scopesFromAccess } from "./api-key-access";

describe("scopesFromAccess", () => {
  it("sends admin alone for full access", () => {
    expect(scopesFromAccess(true, { ...noAccess(), videos: "read" })).toEqual(["admin"]);
  });

  it("sends one scope per resource the key may use", () => {
    expect(scopesFromAccess(false, { ...noAccess(), videos: "write", playback: "read" })).toEqual([
      "videos:write",
      "playback:read",
    ]);
  });

  it("sends nothing for a key with no access, which the form refuses", () => {
    expect(scopesFromAccess(false, noAccess())).toEqual([]);
  });
});

describe("accessFromScopes", () => {
  it("round-trips the dialog's state", () => {
    const access = { ...noAccess(), uploads: "write", live: "read" } as const;
    expect(accessFromScopes(scopesFromAccess(false, access))).toEqual({ fullAccess: false, access });
  });

  it("reads admin as full access", () => {
    expect(accessFromScopes(["admin"]).fullAccess).toBe(true);
  });

  it("keeps the wider level when a key has both", () => {
    expect(accessFromScopes(["videos:read", "videos:write"]).access.videos).toBe("write");
  });
});

describe("describeScopes", () => {
  it("summarizes a key's scopes for the list", () => {
    expect(describeScopes(["admin"])).toBe("Full access");
    expect(describeScopes(["videos:write", "webhooks:read"])).toBe("Videos: read & write, Webhooks: read");
  });
});

describe("expiryFrom", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");

  it("leaves a key that never expires without an expiry", () => {
    expect(expiryFrom("never", now)).toBeUndefined();
  });

  it("counts days from now", () => {
    expect(expiryFrom("30", now)).toBe("2026-01-31T00:00:00.000Z");
    expect(expiryFrom("365", now)).toBe("2027-01-01T00:00:00.000Z");
  });
});
