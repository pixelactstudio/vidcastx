import assert from "node:assert/strict";
import type { SearchResultRecord } from "fumadocs-core/search/client";
import { describe, it } from "vitest";

import { pagesAndHeadings } from "./search-results.ts";

function result(type: SearchResultRecord["type"], content: string, breadcrumbs?: string[]): SearchResultRecord {
  return {
    id: content,
    url: "/docs/self-hosting",
    type,
    content,
    breadcrumbs,
    hastContent: { type: "root", children: [] },
  };
}

describe("pagesAndHeadings", () => {
  it("leaves passages of text out and files a heading under its page", () => {
    const rows = pagesAndHeadings([
      result("page", "Configuration", ["Self-hosting"]),
      result("heading", "Upload limits"),
      result("text", "Files up to 5 GB"),
      result("page", "Uploads"),
      result("heading", "Resume"),
    ]);

    assert.deepEqual(
      rows.map((row) => [row.content, row.breadcrumbs]),
      [
        ["Configuration", ["Self-hosting"]],
        ["Upload limits", ["Self-hosting", "Configuration"]],
        ["Uploads", undefined],
        ["Resume", ["Uploads"]],
      ],
    );
  });
});
