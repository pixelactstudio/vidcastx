import { describe, expect, it } from "vitest";

import { isNavActive } from "./nav-active";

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
