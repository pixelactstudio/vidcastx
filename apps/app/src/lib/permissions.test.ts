import { describe, expect, it } from "vitest";

import { canManage, parseOrgRole } from "#app/lib/permissions";

describe("parseOrgRole", () => {
  it.each([
    ["owner", "owner"],
    ["admin", "admin"],
    ["member", "member"],
  ])("parses %s", (raw, expected) => {
    expect(parseOrgRole(raw)).toBe(expected);
  });

  it("picks the most privileged of several roles", () => {
    expect(parseOrgRole("member, admin")).toBe("admin");
    expect(parseOrgRole("owner,member")).toBe("owner");
  });

  it("ignores unknown roles", () => {
    expect(parseOrgRole("billing,member")).toBe("member");
    expect(parseOrgRole("billing")).toBeNull();
    expect(parseOrgRole("")).toBeNull();
  });
});

describe("canManage", () => {
  it("allows owners and admins only", () => {
    expect(canManage("owner")).toBe(true);
    expect(canManage("admin")).toBe(true);
    expect(canManage("member")).toBe(false);
  });
});
