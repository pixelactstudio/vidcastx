import { z } from "zod";

/**
 * The JSON Schema subset an organization's extraction may use (MKT-43):
 * objects, arrays, strings (optionally an `enum`), numbers, integers and
 * booleans, each with an optional `description`. It is what every provider's
 * structured output accepts, and small enough to check without a JSON Schema
 * library. Every property is always present in the result.
 */
export type ExtractionNode =
  | { type: "object"; description?: string; properties: { name: string; schema: ExtractionNode }[] }
  | { type: "array"; description?: string; items: ExtractionNode; maxItems: number }
  | { type: "string"; description?: string; enum?: string[] }
  | { type: "number" | "integer" | "boolean"; description?: string };

/** Most characters of a schema, as JSON. */
const MAX_SCHEMA_CHARS = 20_000;
/** Objects and arrays nested this deep at most, the root object counting as 1. */
const MAX_DEPTH = 4;
/** Properties across the whole schema. */
const MAX_PROPERTIES = 50;
const MAX_ENUM_VALUES = 50;
const MAX_DESCRIPTION = 500;
const DEFAULT_MAX_ITEMS = 50;
const MAX_ITEMS = 200;
/** Longest string the result may hold; a longer one is cut. */
const MAX_STRING = 10_000;
const PROPERTY_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** The schema used when an organization gives a prompt but no schema: one free-text answer. */
export const DEFAULT_EXTRACTION_SCHEMA = {
  type: "object",
  properties: { answer: { type: "string", description: "The answer to the instructions" } },
} as const;

type Parsed = { ok: true; node: ExtractionNode } | { ok: false; error: string };

interface Budget {
  properties: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(path: string, message: string): Parsed {
  return { ok: false, error: `${path}: ${message}` };
}

type Described = { ok: true; extra: { description?: string } } | { ok: false; error: string };

/** The node's `description`, as fields to spread into it. */
function described(raw: Record<string, unknown>, path: string): Described {
  if (raw.description === undefined || raw.description === "") return { ok: true, extra: {} };
  if (typeof raw.description !== "string" || raw.description.length > MAX_DESCRIPTION) {
    return { ok: false, error: `${path}: description must be text of at most ${String(MAX_DESCRIPTION)} characters` };
  }
  return { ok: true, extra: { description: raw.description } };
}

function parseObject(raw: Record<string, unknown>, path: string, depth: number, budget: Budget): Parsed {
  if (depth > MAX_DEPTH) return fail(path, `objects and arrays nest at most ${String(MAX_DEPTH)} deep`);
  if (!isRecord(raw.properties)) return fail(path, "an object needs `properties`");
  const entries = Object.entries(raw.properties);
  if (entries.length === 0) return fail(path, "an object needs at least one property");
  const properties: { name: string; schema: ExtractionNode }[] = [];
  for (const [name, child] of entries) {
    if (!PROPERTY_NAME.test(name)) {
      return fail(path, `property "${name}" must be letters, digits and underscores, starting with a letter`);
    }
    budget.properties += 1;
    if (budget.properties > MAX_PROPERTIES)
      return fail(path, `a schema has at most ${String(MAX_PROPERTIES)} properties`);
    const parsed = parseNode(child, `${path}.${name}`, depth, budget);
    if (!parsed.ok) return parsed;
    properties.push({ name, schema: parsed.node });
  }
  const text = described(raw, path);
  if (!text.ok) return text;
  return { ok: true, node: { type: "object", properties, ...text.extra } };
}

function parseArray(raw: Record<string, unknown>, path: string, depth: number, budget: Budget): Parsed {
  if (depth > MAX_DEPTH) return fail(path, `objects and arrays nest at most ${String(MAX_DEPTH)} deep`);
  const items = parseNode(raw.items, `${path}[]`, depth, budget);
  if (!items.ok) return items;
  const maxItems = raw.maxItems ?? DEFAULT_MAX_ITEMS;
  if (typeof maxItems !== "number" || !Number.isInteger(maxItems) || maxItems < 1 || maxItems > MAX_ITEMS) {
    return fail(path, `maxItems must be a whole number from 1 to ${String(MAX_ITEMS)}`);
  }
  const text = described(raw, path);
  if (!text.ok) return text;
  return { ok: true, node: { type: "array", items: items.node, maxItems, ...text.extra } };
}

function parseString(raw: Record<string, unknown>, path: string): Parsed {
  const text = described(raw, path);
  if (!text.ok) return text;
  const base = { type: "string" as const, ...text.extra };
  if (raw.enum === undefined) return { ok: true, node: base };
  const values = raw.enum;
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    values.length > MAX_ENUM_VALUES ||
    !values.every((value): value is string => typeof value === "string" && value.length > 0 && value.length <= 200)
  ) {
    return fail(path, `enum must list 1 to ${String(MAX_ENUM_VALUES)} non-empty strings`);
  }
  return { ok: true, node: { ...base, enum: [...new Set(values)] } };
}

function parseNode(raw: unknown, path: string, depth: number, budget: Budget): Parsed {
  if (!isRecord(raw)) return fail(path, "must be a JSON Schema object");
  const type = raw.type;
  switch (type) {
    case "object": {
      return parseObject(raw, path, depth + 1, budget);
    }
    case "array": {
      return parseArray(raw, path, depth + 1, budget);
    }
    case "string": {
      return parseString(raw, path);
    }
    case "number":
    case "integer":
    case "boolean": {
      const text = described(raw, path);
      if (!text.ok) return text;
      return { ok: true, node: { type, ...text.extra } };
    }
    default: {
      return fail(path, "type must be object, array, string, number, integer or boolean");
    }
  }
}

/** Check an organization's schema; the root must be an object. */
export function parseExtractionSchema(raw: unknown): Parsed {
  if (!isRecord(raw) || raw.type !== "object") return fail("schema", "the root must be an object schema");
  if (JSON.stringify(raw).length > MAX_SCHEMA_CHARS) {
    return fail("schema", `at most ${String(MAX_SCHEMA_CHARS)} characters of JSON`);
  }
  return parseNode(raw, "schema", 0, { properties: 0 });
}

/**
 * The schema as providers' structured outputs want it: objects closed with
 * `additionalProperties: false` and every property required.
 */
export function strictJsonSchema(node: ExtractionNode): Record<string, unknown> {
  const text = node.description ? { description: node.description } : {};
  switch (node.type) {
    case "object": {
      return {
        type: "object",
        ...text,
        properties: Object.fromEntries(node.properties.map(({ name, schema }) => [name, strictJsonSchema(schema)])),
        required: node.properties.map(({ name }) => name),
        additionalProperties: false,
      };
    }
    case "array": {
      return { type: "array", ...text, items: strictJsonSchema(node.items) };
    }
    case "string": {
      return { type: "string", ...text, ...(node.enum ? { enum: node.enum } : {}) };
    }
    case "number":
    case "integer":
    case "boolean": {
      return { type: node.type, ...text };
    }
  }
}

/** A validator of a reply against the schema: extra keys are dropped, long lists and strings cut. */
export function extractionValidator(node: ExtractionNode): z.ZodType<unknown> {
  switch (node.type) {
    case "object": {
      return z.object(
        Object.fromEntries(node.properties.map(({ name, schema }) => [name, extractionValidator(schema)])),
      );
    }
    case "array": {
      return z.array(extractionValidator(node.items)).transform((items) => items.slice(0, node.maxItems));
    }
    case "string": {
      return node.enum ? z.enum(node.enum) : z.string().transform((text) => text.slice(0, MAX_STRING));
    }
    case "number": {
      return z.number();
    }
    case "integer": {
      // Models write 3.0 for 3; anything else is rounded rather than refused.
      return z.number().transform((value) => Math.round(value));
    }
    case "boolean": {
      return z.boolean();
    }
  }
}
