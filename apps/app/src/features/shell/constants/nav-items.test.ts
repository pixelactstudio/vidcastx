import { describe, expect, test } from "vitest";

import { navGroupsFor } from "#app/features/shell/constants/nav-items";

function labels(canManage: boolean): string[] {
  return navGroupsFor(canManage).flatMap((group) => group.items.map((item) => item.label));
}

describe("navGroupsFor", () => {
  test("shows owners and admins the audit log, child organizations and usage", () => {
    expect(labels(true)).toEqual(
      expect.arrayContaining(["Audit log", "Child organizations", "Usage", "Learning platforms", "Members"]),
    );
  });

  test("leaves them out for members and viewers, keeping the rest", () => {
    const shown = labels(false);
    expect(shown).not.toContain("Audit log");
    expect(shown).not.toContain("Child organizations");
    expect(shown).not.toContain("Usage");
    expect(shown).not.toContain("Learning platforms");
    expect(shown).toEqual(expect.arrayContaining(["Home", "Library", "Members", "Account"]));
  });
});
