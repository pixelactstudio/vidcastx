import { describe, expect, it } from "vitest";

import { isNavActive, isNavItemActive } from "./nav-active";

describe("isNavActive", () => {
  it("matches the exact path", () => {
    expect(isNavActive("/library", "/library")).toBe(true);
  });

  it("matches nested paths", () => {
    expect(isNavActive("/library/anything", "/library")).toBe(true);
  });

  it("does not match a path that only shares a prefix", () => {
    expect(isNavActive("/library-old", "/library")).toBe(false);
    expect(isNavActive("/trash", "/library")).toBe(false);
  });
});

describe("isNavItemActive", () => {
  const live = { to: "/live/streams", matches: ["/live"] };

  it("matches the entry's own path", () => {
    expect(isNavItemActive("/live/streams", live)).toBe(true);
  });

  it("matches the other paths the entry stands for", () => {
    expect(isNavItemActive("/live/ls_123", live)).toBe(true);
    expect(isNavItemActive("/live/ls_123/broadcast", live)).toBe(true);
  });

  it("matches nothing else", () => {
    expect(isNavItemActive("/library", live)).toBe(false);
    expect(isNavItemActive("/home", { to: "/library" })).toBe(false);
  });

  it("gives a video's own page to the library, not to the list of all videos", () => {
    const library = { to: "/library", owns: ["/videos"] };
    const all = { to: "/videos", exact: true };
    expect(isNavItemActive("/videos/vid_123", library)).toBe(true);
    expect(isNavItemActive("/videos/vid_123", all)).toBe(false);
    expect(isNavItemActive("/videos", all)).toBe(true);
    expect(isNavItemActive("/videos", library)).toBe(false);
  });
});
