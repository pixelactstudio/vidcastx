import { describe, expect, test } from "vitest";

import { folderTree } from "#app/features/members/utils/folder-tree";

describe("folderTree", () => {
  test("puts each folder above its children, siblings by name", () => {
    const lines = folderTree([
      { id: "fld_b", name: "Brand", parentId: null },
      { id: "fld_a2", name: "Zoom", parentId: "fld_a" },
      { id: "fld_a", name: "All hands", parentId: null },
      { id: "fld_a1", name: "Q1", parentId: "fld_a" },
    ]);
    expect(lines).toEqual([
      { id: "fld_a", name: "All hands", depth: 0 },
      { id: "fld_a1", name: "Q1", depth: 1 },
      { id: "fld_a2", name: "Zoom", depth: 1 },
      { id: "fld_b", name: "Brand", depth: 0 },
    ]);
  });

  test("shows a folder whose parent is missing at the top level", () => {
    expect(folderTree([{ id: "fld_x", name: "Orphan", parentId: "fld_gone" }])).toEqual([
      { id: "fld_x", name: "Orphan", depth: 0 },
    ]);
  });

  test("keeps folders caught in a cycle", () => {
    const lines = folderTree([
      { id: "fld_1", name: "One", parentId: "fld_2" },
      { id: "fld_2", name: "Two", parentId: "fld_1" },
    ]);
    expect(lines.map((line) => line.id).toSorted()).toEqual(["fld_1", "fld_2"]);
  });
});
