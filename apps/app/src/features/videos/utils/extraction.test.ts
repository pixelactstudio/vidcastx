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
      { key: "speaker", label: "Speaker", kind: "text", text: "Ada" },
      { key: "minutes", label: "Minutes", kind: "text", text: "12" },
      { key: "live", label: "Live", kind: "text", text: "Yes" },
      { key: "missing", label: "Missing", kind: "text", text: "–" },
      { key: "products", label: "Products", kind: "text", text: "Kite, Hub" },
      { key: "none", label: "None", kind: "text", text: "–" },
    ]);
  });

  it("reads field names as words", () => {
    const labels = extractionEntries({ forSchools: 1, ticket_URL: 2 }).map((entry) => entry.label);
    expect(labels).toEqual(["For schools", "Ticket URL"]);
  });

  it("shows nested values as JSON", () => {
    const [entry] = extractionEntries({ people: [{ name: "Ada" }] });
    expect(entry?.kind).toBe("json");
    expect(entry?.text).toContain('"name": "Ada"');
  });
});
