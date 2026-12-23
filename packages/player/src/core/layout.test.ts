import { describe, expect, it } from "vitest";

import { layoutFor } from "./layout";

describe("layoutFor", () => {
  it.each([
    [1280, "wide"],
    [512, "wide"],
    [511, "compact"],
    [360, "compact"],
    [359, "small"],
    [1, "small"],
  ])("lays a player of %i pixels out as %s", (width, layout) => {
    expect(layoutFor(width)).toBe(layout);
  });

  it("starts wide until the player has a size", () => {
    expect(layoutFor(0)).toBe("wide");
  });
});
