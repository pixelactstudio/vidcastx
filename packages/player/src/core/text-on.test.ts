import { describe, expect, it } from "vitest";

import { textOn } from "./text-on";

describe("textOn", () => {
  it("puts black on light colours and white on dark ones", () => {
    expect(textOn("rgb(34, 211, 238)")).toBe("#000000");
    expect(textOn("rgb(253, 224, 71)")).toBe("#000000");
    expect(textOn("rgb(255, 77, 0)")).toBe("#000000");
    expect(textOn("rgb(29, 78, 216)")).toBe("#ffffff");
    expect(textOn("rgba(0 0 0 / 0.5)")).toBe("#ffffff");
  });

  it("reads a hex colour as it reads rgb", () => {
    expect(textOn("#FACC15")).toBe("#000000");
    expect(textOn("#0e7490")).toBe("#ffffff");
  });

  it("leaves colours it cannot read alone", () => {
    expect(textOn("oklch(0.7 0.2 40)")).toBeNull();
    expect(textOn("")).toBeNull();
  });
});
