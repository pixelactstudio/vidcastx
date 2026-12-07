import { describe, expect, it } from "vitest";

import { buildCreateFolderBody, DEFAULT_FOLDER_COLOR } from "./folder-request";

describe("buildCreateFolderBody", () => {
  it("trims the name and fills the fields the API requires", () => {
    expect(buildCreateFolderBody("  Marketing ", "fld_parent")).toEqual({
      name: "Marketing",
      parentId: "fld_parent",
      visibility: "private",
      color: DEFAULT_FOLDER_COLOR,
      pinned: false,
      defaultVideoPrivate: true,
    });
  });

  it("creates at the root when there is no parent", () => {
    expect(buildCreateFolderBody("Root", null).parentId).toBeNull();
  });

  it("uses a color the API accepts", () => {
    expect(DEFAULT_FOLDER_COLOR).toMatch(/^#[\da-f]{6}$/i);
  });
});
