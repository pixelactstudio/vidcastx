import { describe, expect, it } from "vitest";

import { etagFor, isCompressible, isFresh, negotiateEncoding } from "./static-assets";

describe("negotiateEncoding (WEB-33)", () => {
  it("prefers brotli, then gzip", () => {
    expect(negotiateEncoding("gzip, deflate, br, zstd")).toBe("br");
    expect(negotiateEncoding("gzip, deflate")).toBe("gzip");
    expect(negotiateEncoding("br;q=0, gzip")).toBe("gzip");
    expect(negotiateEncoding("*")).toBe("br");
  });

  it("sends the file as it is when nothing fits", () => {
    expect(negotiateEncoding(undefined)).toBe("identity");
    expect(negotiateEncoding("")).toBe("identity");
    expect(negotiateEncoding("deflate")).toBe("identity");
    expect(negotiateEncoding("gzip;q=0, br;q=0")).toBe("identity");
  });
});

describe("isCompressible", () => {
  it("compresses text assets above 1 KB only", () => {
    expect(isCompressible(".js", 50_000)).toBe(true);
    expect(isCompressible(".js", 200)).toBe(false);
    expect(isCompressible(".woff2", 50_000)).toBe(false);
    expect(isCompressible(".png", 50_000)).toBe(false);
  });
});

describe("isFresh", () => {
  const modified = Date.parse("2026-12-08T10:00:00.500Z");
  const etag = etagFor(1234, modified);

  it("matches the ETag, weak or strong, or a wildcard", () => {
    expect(isFresh({ "if-none-match": etag }, etag, modified)).toBe(true);
    expect(isFresh({ "if-none-match": `"other", ${etag.slice(2)}` }, etag, modified)).toBe(true);
    expect(isFresh({ "if-none-match": "*" }, etag, modified)).toBe(true);
    expect(isFresh({ "if-none-match": '"other"' }, etag, modified)).toBe(false);
  });

  it("falls back to If-Modified-Since, at whole seconds", () => {
    expect(isFresh({ "if-modified-since": "Tue, 08 Dec 2026 10:00:00 GMT" }, etag, modified)).toBe(true);
    expect(isFresh({ "if-modified-since": "Tue, 08 Dec 2026 09:59:59 GMT" }, etag, modified)).toBe(false);
  });

  it("is stale without validators", () => {
    expect(isFresh({}, etag, modified)).toBe(false);
  });

  it("changes the ETag when the file changes", () => {
    expect(etagFor(1234, modified + 1000)).not.toBe(etag);
    expect(etagFor(1235, modified)).not.toBe(etag);
  });
});
