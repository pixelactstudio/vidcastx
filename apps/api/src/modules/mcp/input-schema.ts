import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

/**
 * The JSON Schema an MCP client sees for a tool's arguments, from the zod
 * schema that validates them. Input mode, so fields with defaults stay optional.
 */
export function toInputSchema(schema: z.ZodObject): Tool["inputSchema"] {
  const json = z.toJSONSchema(schema, { io: "input" });
  const properties = Object.fromEntries(
    Object.entries(json.properties ?? {}).flatMap(([key, value]) =>
      typeof value === "object" ? [[key, value] as const] : [],
    ),
  );
  return { type: "object", properties, required: json.required ?? [], additionalProperties: false };
}
