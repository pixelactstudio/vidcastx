import { describe, expect, it } from "vitest";

import { folderLimitLabel } from "./folder-label";
import { invitedFolderIds } from "./invitation";

describe("folder limits and expiry", () => {
  it("names a few folders and counts more", () => {
    expect(folderLimitLabel(null)).toBe("Everything");
    expect(folderLimitLabel([])).toBe("No folders");
    expect(folderLimitLabel(["Brand", "Launch"])).toBe("Brand, Launch");
    expect(folderLimitLabel(["Brand", "Launch"], 1)).toBe("2 folders");
  });

  it("reads an invitation's folders", () => {
    expect(invitedFolderIds({ folderIds: "fld_a,fld_b" })).toEqual(["fld_a", "fld_b"]);
    expect(invitedFolderIds({ folderIds: null })).toBeNull();
  });
});
