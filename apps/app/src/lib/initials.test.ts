import { describe, expect, it } from "vitest";

import { initialsOf } from "./initials";

describe("initialsOf", () => {
  it("takes the first letters of the first two words", () => {
    expect(initialsOf("Dev Talan")).toBe("DT");
    expect(initialsOf("Ada Augusta King")).toBe("AA");
  });

  it("works for a single word and an email", () => {
    expect(initialsOf("ada")).toBe("A");
    expect(initialsOf("ada.lovelace@example.com")).toBe("AL");
  });

  it("falls back for empty input", () => {
    expect(initialsOf("  ")).toBe("?");
  });
});
