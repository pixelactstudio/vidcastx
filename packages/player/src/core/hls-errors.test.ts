import { describe, expect, it } from "vitest";

import { fatalErrorAction, hlsErrorStatus, hlsErrorType } from "./hls-errors";

describe("fatalErrorAction", () => {
  it("retries network errors a few times, then gives up", () => {
    expect(fatalErrorAction("networkError", { network: 0, media: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 2, media: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 3, media: 0 })).toBe("fail");
  });

  it("recovers a media error once", () => {
    expect(fatalErrorAction("mediaError", { network: 0, media: 0 })).toBe("recover-media");
    expect(fatalErrorAction("mediaError", { network: 0, media: 1 })).toBe("fail");
  });

  it("fails on anything else, and on errors that did not come from hls.js", () => {
    expect(fatalErrorAction("otherError", { network: 0, media: 0 })).toBe("fail");
    expect(fatalErrorAction("keySystemError", { network: 0, media: 0 })).toBe("fail");
    expect(fatalErrorAction(null, { network: 0, media: 0 })).toBe("fail");
  });
});

describe("fatalErrorAction on expired segment URLs (WEB-02)", () => {
  const fresh = { network: 0, media: 0, reload: 0 };

  it("reloads the source when storage refuses a presigned URL", () => {
    expect(fatalErrorAction("networkError", fresh, 403)).toBe("reload-source");
    expect(fatalErrorAction("networkError", fresh, 401)).toBe("reload-source");
    expect(fatalErrorAction("networkError", fresh, 410)).toBe("reload-source");
  });

  it("reloads the source once plain retries are used up", () => {
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 0 }, null)).toBe("reload-source");
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 0 }, 500)).toBe("reload-source");
  });

  it("gives up after two reloads in a row", () => {
    expect(fatalErrorAction("networkError", { network: 0, media: 0, reload: 2 }, 403)).toBe("fail");
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 2 }, null)).toBe("fail");
  });
});

describe("hlsErrorStatus", () => {
  it("reads the HTTP status hls.js keeps with a failed load", () => {
    expect(hlsErrorStatus({ data: { type: "networkError", response: { code: 403, text: "Forbidden" } } })).toBe(403);
  });

  it("returns null without a response", () => {
    expect(hlsErrorStatus(null)).toBeNull();
    expect(hlsErrorStatus({ data: { type: "networkError" } })).toBeNull();
    expect(hlsErrorStatus({ data: { response: { code: "403" } } })).toBeNull();
    expect(hlsErrorStatus({ data: { response: null } })).toBeNull();
  });
});

describe("hlsErrorType", () => {
  it("reads the hls.js error type the media element keeps with its error", () => {
    const error = {
      code: 2,
      message: "network",
      data: { type: "networkError", details: "fragLoadError", fatal: true },
    };
    expect(hlsErrorType(error)).toBe("networkError");
  });

  it("returns null for errors without hls.js data", () => {
    expect(hlsErrorType(null)).toBeNull();
    expect(hlsErrorType(undefined)).toBeNull();
    expect(hlsErrorType({ code: 3, message: "decode" })).toBeNull();
    expect(hlsErrorType({ code: 3, data: null })).toBeNull();
    expect(hlsErrorType({ code: 3, data: { details: "x" } })).toBeNull();
    expect(hlsErrorType({ code: 3, data: { type: 7 } })).toBeNull();
  });
});
