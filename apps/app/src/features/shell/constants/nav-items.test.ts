import { describe, expect, test } from "vitest";

import { navGroupsFor, sidebarGroupsFor } from "#app/features/shell/constants/nav-items";

const OWNER = { canManage: true, canEdit: true };
const MEMBER = { canManage: false, canEdit: true };
const VIEWER = { canManage: false, canEdit: false };

function labels(role: typeof OWNER): string[] {
  return navGroupsFor(role, false).flatMap((group) => group.items.map((item) => item.label));
}

describe("navGroupsFor", () => {
  test("shows owners and admins the audit log, child organizations and usage", () => {
    expect(labels(OWNER)).toEqual(
      expect.arrayContaining(["Audit log", "Child organizations", "Usage", "Learning platforms", "Members"]),
    );
  });

  test("leaves them out for members and viewers, keeping the rest", () => {
    const shown = labels(MEMBER);
    expect(shown).not.toContain("Audit log");
    expect(shown).not.toContain("Child organizations");
    expect(shown).not.toContain("Usage");
    expect(shown).not.toContain("Learning platforms");
    expect(shown).toEqual(expect.arrayContaining(["Home", "Search", "Library", "Members", "Account"]));
  });

  test("groups the destinations only while something is typed", () => {
    expect(navGroupsFor(OWNER, false).map((group) => group.label)).toEqual(["Go to"]);
    expect(navGroupsFor(OWNER, true).map((group) => group.label)).toEqual([
      "Go to",
      "Media",
      "Compliance",
      "Developers",
      "Settings",
    ]);
  });
});

describe("sidebarGroupsFor", () => {
  test("shows viewers neither Compliance nor Developers", () => {
    expect(sidebarGroupsFor(VIEWER).map((group) => group.label)).toEqual([null, "Media"]);
  });
});
