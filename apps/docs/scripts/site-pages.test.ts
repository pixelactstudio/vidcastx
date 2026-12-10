import assert from "node:assert/strict";
import { describe, it } from "vitest";

import { apiPageUrls, markdownUrl, prerenderPages } from "./site-pages.ts";

const document = {
  openapi: "3.0.3",
  paths: {
    "/api/v1/videos": {
      parameters: [],
      get: { tags: ["Videos"], summary: "List videos" },
      post: { tags: ["Videos", "Uploads"], summary: "Create a video" },
    },
    "/api/v1/health": { get: { operationId: "getHealth" } },
    "/api/v1/odd": { delete: {}, summary: "not an operation" },
  },
};

describe("apiPageUrls", () => {
  it("names a page per operation after its summary, in a folder per tag", () => {
    assert.deepEqual(apiPageUrls(document), [
      "/docs/api-reference/videos/list-videos",
      "/docs/api-reference/videos/create-a-video",
      "/docs/api-reference/uploads/create-a-video",
      "/docs/api-reference/unknown/gethealth",
      "/docs/api-reference/unknown/delete-api-v1-odd",
    ]);
  });

  it("finds nothing in something that is not an OpenAPI document", () => {
    assert.deepEqual(apiPageUrls(null), []);
    assert.deepEqual(apiPageUrls({ paths: [] }), []);
    assert.deepEqual(apiPageUrls({ paths: { "/a": "nope" } }), []);
  });
});

describe("markdownUrl", () => {
  it("adds .md to a page, and serves the front page as index.md", () => {
    assert.equal(markdownUrl("/docs/video/uploads"), "/docs/video/uploads.md");
    assert.equal(markdownUrl("/docs"), "/docs/index.md");
  });
});

describe("prerenderPages", () => {
  it("lists every content page, its markdown twin, every API page and the site's files", () => {
    const pages = prerenderPages(["(docs)/index.mdx", "self-hosting/index.mdx", "guides/meta.json"], {
      paths: { "/a": { get: { tags: ["Search"], summary: "Search videos" } } },
    });
    assert.deepEqual(pages, [
      "/docs",
      "/docs/self-hosting",
      "/docs/index.md",
      "/docs/self-hosting.md",
      "/docs/api-reference/search/search-videos",
      "/sitemap.xml",
      "/robots.txt",
      "/api/search.json",
      "/openapi.json",
      "/llms.txt",
      "/llms-full.txt",
    ]);
  });
});
