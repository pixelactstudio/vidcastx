import { toInputSchema } from "@server/modules/mcp/input-schema";
import { describe, expect, it } from "vitest";
import { z } from "zod";

describe("toInputSchema", () => {
  it("describes an object with its required fields, leaving defaulted ones optional", () => {
    const schema = toInputSchema(
      z.object({
        query: z.string().min(1).describe("What to look for"),
        limit: z.number().int().default(10),
        cursor: z.string().optional(),
      }),
    );

    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(["query"]);
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties ?? {})).toEqual(["query", "limit", "cursor"]);
    expect(schema.properties?.query).toEqual({ type: "string", minLength: 1, description: "What to look for" });
    expect(schema.properties?.limit).toEqual(expect.objectContaining({ type: "integer", default: 10 }));
    expect(schema.properties?.cursor).toEqual({ type: "string" });
  });
});
