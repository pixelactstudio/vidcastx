/* eslint-disable @typescript-eslint/no-floating-promises -- node:test registers describe/it blocks; the runner awaits them */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { OpenApiDocument } from "./api-reference.ts";
import { describeType, exampleValue, flatten, isOpenApiDocument, renderApiReference } from "./api-reference.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const spec: OpenApiDocument = {
  info: { title: "Test API" },
  tags: [
    { name: "Videos", description: "Manage {videos}." },
    { name: "API Keys", description: "Keys." },
    { name: "Unused", description: "No operations." },
  ],
  paths: {
    "/api/v1/videos": {
      post: {
        tags: ["Videos"],
        summary: "Create a video",
        description: "Creates a <draft>.",
        security: [{ apiKey: [] }, { sessionCookie: [] }],
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["filename"],
                properties: {
                  filename: { type: "string", maxLength: 255 },
                  visibility: { type: "string", enum: ["private", "public"] },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
              },
            },
          },
          "400": { description: "Response for status 400" },
        },
      },
    },
    "/api/v1/api-keys/{id}": {
      delete: {
        tags: ["API Keys"],
        summary: "Revoke an API key",
        security: [{ sessionCookie: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^key_" } }],
        responses: { "404": { description: "Response for status 404" } },
      },
    },
  },
};

function pageContent(files: ReturnType<typeof renderApiReference>, name: string): string {
  const page = files.find((file) => file.path === name);
  assert.ok(page, `${name} was not generated`);
  return page.content;
}

describe("renderApiReference", () => {
  const files = renderApiReference(spec);

  it("writes one page per tag that has operations, plus the sidebar meta", () => {
    assert.deepEqual(files.map((file) => file.path).toSorted(), ["api-keys.mdx", "meta.json", "videos.mdx"]);
    const meta: unknown = JSON.parse(pageContent(files, "meta.json"));
    assert.deepEqual(meta, { title: "API reference", pages: ["index", "videos", "api-keys", "verifying-webhooks"] });
  });

  it("renders method, path, authentication, body fields and a curl example", () => {
    const page = pageContent(files, "videos.mdx");
    assert.match(page, /^## Create a video$/m);
    assert.match(page, /`POST` `\/api\/v1\/videos`/);
    assert.match(page, /\*\*Authentication\.\*\* An API key .* or a signed-in session cookie\./);
    assert.match(page, /\| `filename` \| `string` \| yes \| max 255 characters \|/);
    assert.match(page, /\| `visibility` \| `"private" \\\| "public"` \| no \|/);
    assert.match(page, /\| `id` \| `string` \|/);
    assert.match(page, /- `400` Bad request/);
    assert.match(page, /curl -X POST "\$VIDCASTX_URL\/api\/v1\/videos"/);
    assert.match(page, /-H "Authorization: Bearer \$VIDCASTX_API_KEY"/);
    assert.match(page, /-d '\{"filename":"launch.mp4"\}'/);
  });

  it("marks session-only operations and fills path parameters in the example", () => {
    const page = pageContent(files, "api-keys.mdx");
    assert.match(page, /A signed-in session cookie\. API keys are refused\./);
    assert.match(page, /"\$VIDCASTX_URL\/api\/v1\/api-keys\/key_abc123"/);
    assert.match(page, /-b "better-auth\.session_token=\$VIDCASTX_SESSION"/);
  });

  it("escapes MDX syntax in prose but not inside code", () => {
    const page = pageContent(files, "videos.mdx");
    assert.match(page, /Manage \\\{videos\}\./);
    assert.match(page, /Creates a &lt;draft>\./);
  });

  it("marks every page as generated", () => {
    for (const file of files.filter((f) => f.path.endsWith(".mdx"))) {
      assert.match(file.content, /Generated from openapi\.json/);
    }
  });
});

describe("schema helpers", () => {
  it("collapses Elysia's string-or-number unions to one type", () => {
    const numeric = {
      anyOf: [
        { type: "string", format: "numeric" },
        { type: "number", minimum: 1 },
      ],
    };
    assert.equal(describeType(numeric), "number");
    assert.equal(describeType({ anyOf: [{ type: "boolean" }, { type: "string", format: "boolean" }] }), "boolean");
  });

  it("names dates, nullables, enums and arrays", () => {
    assert.equal(describeType({ type: "Date" }), "string (date-time)");
    assert.equal(
      describeType({
        anyOf: [{ type: "string", format: "date-time" }, { type: "string", format: "date" }, { type: "number" }],
      }),
      "string (date-time)",
    );
    assert.equal(describeType({ type: ["string", "null"] }), "string | null");
    assert.equal(describeType({ type: "string", enum: ["a", "b"] }), '"a" | "b"');
    assert.equal(describeType({ type: "array", items: { type: "string" } }), "array<string>");
    assert.equal(describeType({}), "any");
  });

  it("flattens nested objects and arrays of objects", () => {
    const rows = flatten({
      type: "object",
      required: ["a"],
      properties: {
        a: { type: "object", properties: { b: { type: "string" } } },
        list: { type: "array", items: { type: "object", properties: { c: { type: "number" } } } },
      },
    });
    assert.deepEqual(
      rows.map((row) => [row.name, row.type, row.required]),
      [
        ["a", "object", true],
        ["a.b", "string", false],
        ["list", "array<object>", false],
        ["list[].c", "number", false],
      ],
    );
    assert.deepEqual(
      flatten({ type: "array", items: { type: "object", properties: { n: { type: "number" } } } }).map((r) => r.name),
      ["[].n"],
    );
  });

  it("builds example values from the schema", () => {
    assert.equal(exampleValue("x", { type: "string", pattern: "^vid_" }), "vid_abc123");
    assert.equal(exampleValue("x", { type: "integer", minimum: 60 }), 60);
    assert.equal(exampleValue("x", { type: "string", enum: ["private", "public"] }), "private");
    assert.deepEqual(exampleValue("x", { type: "array", items: { type: "boolean" } }), [true]);
  });
});

describe("the committed API reference", () => {
  it("documents every operation of the committed OpenAPI document", async () => {
    const parsed: unknown = JSON.parse(await readFile(path.join(root, "content/openapi.json"), "utf8"));
    assert.ok(isOpenApiDocument(parsed));

    const pages = renderApiReference(parsed)
      .map((file) => file.content)
      .join("\n");
    const missing = Object.entries(parsed.paths).flatMap(([route, item]) =>
      Object.keys(item)
        .filter((method) => !pages.includes(`\`${method.toUpperCase()}\` \`${route}\``))
        .map((method) => `${method.toUpperCase()} ${route}`),
    );
    assert.deepEqual(missing, []);
  });

  it("has a page on disk for every entry of the sidebar", async () => {
    const meta: unknown = JSON.parse(await readFile(path.join(root, "content/docs/api-reference/meta.json"), "utf8"));
    assert.ok(typeof meta === "object" && meta !== null && "pages" in meta && Array.isArray(meta.pages));
    for (const page of meta.pages) {
      assert.ok(
        existsSync(path.join(root, "content/docs/api-reference", `${String(page)}.mdx`)),
        `${String(page)}.mdx`,
      );
    }
  });
});
