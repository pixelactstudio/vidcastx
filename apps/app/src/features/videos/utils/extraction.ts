/** One field of an extraction result, ready to show: short values as text, nested ones as JSON. */
export interface ExtractionEntry {
  key: string;
  kind: "text" | "json";
  text: string;
}

function isScalar(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function scalarText(value: string | number | boolean | null): string {
  if (value === null) return "–";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function entryOf(key: string, value: unknown): ExtractionEntry {
  if (isScalar(value)) return { key, kind: "text", text: scalarText(value) };
  if (Array.isArray(value) && value.every((item) => isScalar(item))) {
    return { key, kind: "text", text: value.length === 0 ? "–" : value.map((item) => scalarText(item)).join(", ") };
  }
  return { key, kind: "json", text: JSON.stringify(value, null, 2) };
}

/** The top-level fields of an extraction result, in the order the schema gave them. */
export function extractionEntries(extraction: Record<string, unknown>): ExtractionEntry[] {
  return Object.entries(extraction).map(([key, value]) => entryOf(key, value));
}
