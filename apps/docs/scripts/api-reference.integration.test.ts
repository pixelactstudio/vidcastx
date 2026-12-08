import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

import { isOpenApiDocument, renderApiReference } from "./api-reference.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
