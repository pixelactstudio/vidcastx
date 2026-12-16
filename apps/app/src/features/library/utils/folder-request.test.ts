import { describe, expect, it } from "vitest";

import { buildCreateFolderBody, DEFAULT_FOLDER_COLOR } from "./folder-request";

describe("buildCreateFolderBody", () => {
  it("trims the name and sends the parent and the default color", () => {
    expect(buildCreateFolderBody("  Marketing ", "fld_parent")).toEqual({
      name: "Marketing",
      parentId: "fld_parent",
      color: DEFAULT_FOLDER_COLOR,
    });
  });

  it("creates at the root when there is no parent", () => {
    expect(buildCreateFolderBody("Root", null).parentId).toBeNull();
  });

  it("uses a color the API accepts", () => {
    expect(DEFAULT_FOLDER_COLOR).toMatch(/^#[\da-f]{6}$/i);
  });
});
