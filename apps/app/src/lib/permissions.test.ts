import { describe, expect, it } from "vitest";

import {
  assignableRoles,
  canEdit,
  canManage,
  canManageDeveloperTools,
  canManageMembers,
  canModifyMember,
  parseOrgRole,
} from "#app/lib/permissions";

describe("parseOrgRole", () => {
  it.each([
    ["owner", "owner"],
    ["admin", "admin"],
    ["member", "member"],
    ["viewer", "viewer"],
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

describe("canEdit (MKT-16)", () => {
  it("lets everyone but a viewer change things", () => {
    expect(canEdit("owner")).toBe(true);
    expect(canEdit("member")).toBe(true);
    expect(canEdit("viewer")).toBe(false);
  });
});

describe("canManageDeveloperTools", () => {
  it("allows owners and admins only (API keys and webhooks are credentials)", () => {
    expect(canManageDeveloperTools("owner")).toBe(true);
    expect(canManageDeveloperTools("admin")).toBe(true);
    expect(canManageDeveloperTools("member")).toBe(false);
  });
});

describe("canManageMembers", () => {
  it("allows owners and admins only", () => {
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
    expect(canManageMembers("member")).toBe(false);
  });
});

describe("canModifyMember", () => {
  it("lets an owner modify anyone but themselves", () => {
    expect(canModifyMember({ actor: "owner", target: "owner", isSelf: false })).toBe(true);
    expect(canModifyMember({ actor: "owner", target: "admin", isSelf: false })).toBe(true);
    expect(canModifyMember({ actor: "owner", target: "member", isSelf: false })).toBe(true);
    expect(canModifyMember({ actor: "owner", target: "owner", isSelf: true })).toBe(false);
  });

  it("keeps admins away from owners", () => {
    expect(canModifyMember({ actor: "admin", target: "owner", isSelf: false })).toBe(false);
    expect(canModifyMember({ actor: "admin", target: "admin", isSelf: false })).toBe(true);
    expect(canModifyMember({ actor: "admin", target: "member", isSelf: false })).toBe(true);
    expect(canModifyMember({ actor: "admin", target: "member", isSelf: true })).toBe(false);
  });

  it("gives members no say", () => {
    expect(canModifyMember({ actor: "member", target: "member", isSelf: false })).toBe(false);
  });
});

describe("assignableRoles", () => {
  it("never offers a role above the caller's own", () => {
    expect(assignableRoles("owner")).toEqual(["viewer", "member", "admin", "owner"]);
    expect(assignableRoles("admin")).toEqual(["viewer", "member", "admin"]);
    expect(assignableRoles("member")).toEqual([]);
    expect(assignableRoles("viewer")).toEqual([]);
  });
});
