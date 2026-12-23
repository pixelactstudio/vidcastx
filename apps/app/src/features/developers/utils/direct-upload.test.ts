import { describe, expect, it } from "vitest";

import { canCancelDirectUpload, DIRECT_UPLOAD_STATES, isDirectUploadStatus } from "./direct-upload";

describe("direct uploads (CFGO-14)", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");

  it("only cancels a waiting upload that has not expired", () => {
    expect(canCancelDirectUpload({ status: "waiting", expiresAt: "2026-12-10T13:00:00Z" }, now)).toBe(true);
    expect(canCancelDirectUpload({ status: "waiting", expiresAt: "2026-12-10T11:00:00Z" }, now)).toBe(false);
    expect(canCancelDirectUpload({ status: "completed", expiresAt: "2026-12-10T13:00:00Z" }, now)).toBe(false);
  });

  it("names the states and recognises filter values", () => {
    expect(DIRECT_UPLOAD_STATES.timed_out.label).toBe("Timed out");
    expect(isDirectUploadStatus("errored")).toBe(true);
    expect(isDirectUploadStatus("all")).toBe(false);
  });
});
