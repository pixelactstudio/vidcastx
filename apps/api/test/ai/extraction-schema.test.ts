import type { ExtractionNode } from "@server/ai/extraction-schema";
import { extractionValidator, parseExtractionSchema, strictJsonSchema } from "@server/ai/extraction-schema";
import { describe, expect, it } from "vitest";

function parsed(raw: unknown): ExtractionNode {
  const result = parseExtractionSchema(raw);
  if (!result.ok) throw new Error(result.error);
  return result.node;
}

const meeting = {
  type: "object",
  properties: {
    speakers: { type: "array", items: { type: "string" }, maxItems: 3, description: "Who speaks" },
    sentiment: { type: "string", enum: ["positive", "neutral", "negative"] },
    minutes: { type: "integer" },
    action: {
      type: "object",
      properties: { owner: { type: "string" }, done: { type: "boolean" } },
    },
  },
};

describe("parseExtractionSchema", () => {
  it("accepts the supported subset", () => {
    expect(parseExtractionSchema(meeting).ok).toBe(true);
  });

  it("refuses a root that is not an object", () => {
    expect(parseExtractionSchema({ type: "string" })).toEqual({
      ok: false,
      error: "schema: the root must be an object schema",
    });
    expect(parseExtractionSchema([1]).ok).toBe(false);
  });

  it("refuses unsupported types, bad names and empty objects, saying where", () => {
    const nullType = parseExtractionSchema({ type: "object", properties: { x: { type: "null" } } });
    expect(nullType.ok).toBe(false);
    expect(nullType.ok ? "" : nullType.error).toContain("schema.x");
    expect(parseExtractionSchema({ type: "object", properties: { "a-b": { type: "string" } } }).ok).toBe(false);
    expect(parseExtractionSchema({ type: "object", properties: {} }).ok).toBe(false);
    expect(parseExtractionSchema({ type: "object", properties: { s: { type: "string", enum: [] } } }).ok).toBe(false);
  });

  it("limits nesting and array length", () => {
    const deep = {
      type: "object",
      properties: {
        a: {
          type: "object",
          properties: {
            b: {
              type: "object",
              properties: {
                c: { type: "object", properties: { d: { type: "object", properties: { e: { type: "string" } } } } },
              },
            },
          },
        },
      },
    };
    expect(parseExtractionSchema(deep).ok).toBe(false);
    const long = { type: "object", properties: { l: { type: "array", items: { type: "string" }, maxItems: 500 } } };
    expect(parseExtractionSchema(long).ok).toBe(false);
  });
});

describe("strictJsonSchema", () => {
  it("closes every object and requires every property", () => {
    const strict = strictJsonSchema(parsed(meeting));
    expect(strict).toMatchObject({
      type: "object",
      required: ["speakers", "sentiment", "minutes", "action"],
      additionalProperties: false,
      properties: {
        speakers: { type: "array", description: "Who speaks", items: { type: "string" } },
        sentiment: { type: "string", enum: ["positive", "neutral", "negative"] },
        action: { required: ["owner", "done"], additionalProperties: false },
      },
    });
  });
});

describe("extractionValidator", () => {
  const validate = extractionValidator(parsed(meeting));

  it("keeps a valid reply, cutting long lists, rounding integers and dropping extra keys", () => {
    expect(
      validate.parse({
        speakers: ["Ada", "Grace", "Linus", "Ken"],
        sentiment: "positive",
        minutes: 12.4,
        action: { owner: "Ada", done: false },
        extra: "ignored",
      }),
    ).toEqual({
      speakers: ["Ada", "Grace", "Linus"],
      sentiment: "positive",
      minutes: 12,
      action: { owner: "Ada", done: false },
    });
  });

  it("refuses a reply of the wrong shape", () => {
    expect(
      validate.safeParse({ speakers: [], sentiment: "angry", minutes: 1, action: { owner: "", done: true } }).success,
    ).toBe(false);
    expect(validate.safeParse({ speakers: [] }).success).toBe(false);
  });
});
