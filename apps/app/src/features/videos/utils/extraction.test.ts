import { describe, expect, it } from "vitest";

import { extractionEntries } from "./extraction";

describe("extractionEntries", () => {
  it("shows scalars and lists of scalars as text", () => {
    expect(
      extractionEntries({
        speaker: "Ada",
        minutes: 12,
        live: true,
        missing: null,
        products: ["Kite", "Hub"],
        none: [],
      }),
    ).toEqual([
      { key: "speaker", kind: "text", text: "Ada" },
      { key: "minutes", kind: "text", text: "12" },
      { key: "live", kind: "text", text: "Yes" },
      { key: "missing", kind: "text", text: "–" },
      { key: "products", kind: "text", text: "Kite, Hub" },
      { key: "none", kind: "text", text: "–" },
    ]);
  });

  it("shows nested values as JSON", () => {
    const [entry] = extractionEntries({ people: [{ name: "Ada" }] });
    expect(entry?.kind).toBe("json");
    expect(entry?.text).toContain('"name": "Ada"');
  });
});
