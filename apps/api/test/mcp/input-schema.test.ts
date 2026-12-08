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
    expect(schema.properties).toEqual({
      query: { type: "string", minLength: 1, description: "What to look for" },
      limit: expect.objectContaining({ type: "integer", default: 10 }),
      cursor: { type: "string" },
    });
  });
});
