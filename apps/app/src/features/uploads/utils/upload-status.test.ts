import { describe, expect, it } from "vitest";

import { trayTitle, uploadStatusText } from "./upload-status";

describe("uploadStatusText", () => {
  it("describes each status", () => {
    expect(uploadStatusText({ status: "queued", progress: 0, error: null })).toBe(
      "Waiting for the uploads ahead of it",
    );
    expect(uploadStatusText({ status: "creating", progress: 0, error: null })).toBe("Preparing...");
    expect(uploadStatusText({ status: "uploading", progress: 42, error: null })).toBe("Uploading 42%");
    expect(uploadStatusText({ status: "complete", progress: 100, error: null })).toMatch(/Processing has started/);
    expect(uploadStatusText({ status: "cancelled", progress: 10, error: null })).toBe("Cancelled");
  });

  it("shows the failure reason, or a generic one", () => {
    expect(uploadStatusText({ status: "error", progress: 5, error: "Network down" })).toBe("Network down");
    expect(uploadStatusText({ status: "error", progress: 5, error: null })).toBe("The upload failed");
  });
});

describe("trayTitle", () => {
  it("counts what is transferring, then what has finished", () => {
    expect(trayTitle([{ status: "uploading" }, { status: "queued" }, { status: "complete" }, { status: "error" }])).toBe(
      "Uploading 1 of 4",
    );
    expect(trayTitle([{ status: "queued" }])).toBe("Uploading 1 of 1");
    expect(trayTitle([{ status: "complete" }, { status: "cancelled" }])).toBe("2 uploads finished");
    expect(trayTitle([])).toBe("Uploads");
  });
});
