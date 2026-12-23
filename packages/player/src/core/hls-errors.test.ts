import { describe, expect, it } from "vitest";

import {
  fatalErrorAction,
  hlsErrorStatus,
  hlsErrorType,
  hlsManifestFailed,
  RECOVERY_RESET_SECONDS,
  RecoveryBudget,
} from "./hls-errors";

describe("fatalErrorAction", () => {
  it("retries network errors a few times, then gives up", () => {
    expect(fatalErrorAction("networkError", { network: 0, media: 0, reload: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 2, media: 0, reload: 0 })).toBe("retry-load");
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 2 })).toBe("fail");
  });

  it("recovers a media error once", () => {
    expect(fatalErrorAction("mediaError", { network: 0, media: 0, reload: 0 })).toBe("recover-media");
    expect(fatalErrorAction("mediaError", { network: 0, media: 1, reload: 0 })).toBe("fail");
  });

  it("fails on anything else, and on errors that did not come from hls.js", () => {
    expect(fatalErrorAction("otherError", { network: 0, media: 0, reload: 0 })).toBe("fail");
    expect(fatalErrorAction("keySystemError", { network: 0, media: 0, reload: 0 })).toBe("fail");
    expect(fatalErrorAction(null, { network: 0, media: 0, reload: 0 })).toBe("fail");
  });
});

describe("fatalErrorAction on expired segment URLs (WEB-02)", () => {
  const fresh = { network: 0, media: 0, reload: 0 };

  it("reloads the source when storage refuses a presigned URL", () => {
    expect(fatalErrorAction("networkError", fresh, { status: 403 })).toBe("reload-source");
    expect(fatalErrorAction("networkError", fresh, { status: 401 })).toBe("reload-source");
    expect(fatalErrorAction("networkError", fresh, { status: 410 })).toBe("reload-source");
  });

  it("reloads the source once plain retries are used up", () => {
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 0 })).toBe("reload-source");
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 0 }, { status: 500 })).toBe(
      "reload-source",
    );
  });

  it("gives up after two reloads in a row", () => {
    expect(fatalErrorAction("networkError", { network: 0, media: 0, reload: 2 }, { status: 403 })).toBe("fail");
    expect(fatalErrorAction("networkError", { network: 3, media: 0, reload: 2 })).toBe("fail");
  });
});

describe("fatalErrorAction without a master playlist", () => {
  it.each([404, 500, null])("loads the source again twice, then fails (status %s)", (status) => {
    const budget = new RecoveryBudget();
    const next = () => fatalErrorAction("networkError", budget.attempts, { status, manifest: false });
    expect(next()).toBe("reload-source");
    budget.recovered("reload", 0);
    expect(next()).toBe("reload-source");
    budget.recovered("reload", 0);
    expect(next()).toBe("fail");
  });

  it("fails at once when nothing in the playlist can play", () => {
    expect(fatalErrorAction("mediaError", { network: 0, media: 0, reload: 0 }, { manifest: false })).toBe("fail");
  });
});

describe("hlsManifestFailed", () => {
  it("tells errors of the master playlist from those of what it lists", () => {
    expect(hlsManifestFailed({ data: { type: "networkError", details: "manifestLoadError" } })).toBe(true);
    expect(hlsManifestFailed({ data: { type: "networkError", details: "levelLoadError" } })).toBe(false);
    expect(hlsManifestFailed({ data: { type: "networkError" } })).toBe(false);
    expect(hlsManifestFailed(null)).toBe(false);
  });
});

describe("RecoveryBudget (WEB-03)", () => {
  it("counts recoveries until playback runs on past the last one", () => {
    const budget = new RecoveryBudget();
    budget.recovered("network", 100);
    budget.recovered("network", 101);
    budget.recovered("media", 101);
    expect(budget.attempts).toEqual({ network: 2, media: 1, reload: 0 });
    expect(budget.progressed(101 + RECOVERY_RESET_SECONDS - 1)).toBe(false);
    expect(budget.attempts.network).toBe(2);
    expect(budget.progressed(101 + RECOVERY_RESET_SECONDS)).toBe(true);
    expect(budget.attempts).toEqual({ network: 0, media: 0, reload: 0 });
  });

  it("lets a long video survive more blips than one budget holds", () => {
    const budget = new RecoveryBudget();
    for (let blip = 0; blip < 10; blip += 1) {
      const at = blip * 60;
      expect(fatalErrorAction("networkError", budget.attempts)).toBe("retry-load");
      budget.recovered("network", at);
      budget.progressed(at + 30);
    }
  });

  it("does nothing while no recovery happened, or when the viewer seeks back", () => {
    const budget = new RecoveryBudget();
    expect(budget.progressed(500)).toBe(false);
    budget.recovered("reload", 500);
    expect(budget.progressed(20)).toBe(false);
    expect(budget.attempts.reload).toBe(1);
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
