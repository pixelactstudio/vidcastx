import { describe, expect, it } from "vitest";

import { folderLimitLabel } from "./folder-label";
import { expiresIn, invitedFolderIds } from "./invitation";

describe("folder limits and expiry", () => {
  it("names one folder and counts more", () => {
    expect(folderLimitLabel(null)).toBe("Everything");
    expect(folderLimitLabel([])).toBe("No folders");
    expect(folderLimitLabel(["Brand"])).toBe("Limited · Brand");
    expect(folderLimitLabel(["Brand", "Launch"])).toBe("Limited · 2 folders");
  });

  it("reads an invitation's folders and time left", () => {
    expect(invitedFolderIds({ folderIds: "fld_a,fld_b" })).toEqual(["fld_a", "fld_b"]);
    expect(invitedFolderIds({ folderIds: null })).toBeNull();
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(expiresIn("2026-12-06T01:00:00Z", now)).toBe("in 5 days");
    expect(expiresIn("2026-12-01T05:00:00Z", now)).toBe("today");
  });
});
