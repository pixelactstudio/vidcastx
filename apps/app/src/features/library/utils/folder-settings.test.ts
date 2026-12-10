import { describe, expect, it } from "vitest";

import { buildFolderPatch, settingsFromFolder } from "./folder-settings";

const folder = {
  name: "Marketing",
  description: null,
  color: "#64748B",
  visibility: "private" as const,
  defaultVideoPrivate: true,
  pinned: false,
};

describe("settingsFromFolder", () => {
  it("fills blanks for a folder without a description, and private videos when the setting is unknown", () => {
    expect(settingsFromFolder({ ...folder, defaultVideoPrivate: undefined })).toEqual({
      name: "Marketing",
      description: "",
      color: "#64748B",
      visibility: "private",
      defaultVideoPrivate: true,
      pinned: false,
    });
  });
});

describe("buildFolderPatch", () => {
  it("sends nothing when nothing changed, whatever the color's case", () => {
    expect(buildFolderPatch(folder, { ...settingsFromFolder(folder), color: "#64748b" })).toEqual({});
  });

  it("sends only the changed fields, with the name trimmed", () => {
    expect(
      buildFolderPatch(folder, {
        ...settingsFromFolder(folder),
        name: "  Campaigns ",
        color: "#ef4444",
        pinned: true,
        defaultVideoPrivate: false,
      }),
    ).toEqual({ name: "Campaigns", color: "#ef4444", pinned: true, defaultVideoPrivate: false });
  });

  it("clears an emptied description with null", () => {
    const described = { ...folder, description: "Launch videos" };
    expect(buildFolderPatch(described, { ...settingsFromFolder(described), description: "  " })).toEqual({
      description: null,
    });
  });
});
