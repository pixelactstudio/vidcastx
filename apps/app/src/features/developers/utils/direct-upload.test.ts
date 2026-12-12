import { describe, expect, it } from "vitest";

import {
  canCancelDirectUpload,
  directUploadLabel,
  isDirectUploadStatus,
  pageCount,
} from "#app/features/developers/utils/direct-upload";

describe("direct uploads (CFGO-14)", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");

  it("only cancels a waiting upload that has not expired", () => {
    expect(canCancelDirectUpload({ status: "waiting", expiresAt: "2026-12-10T13:00:00Z" }, now)).toBe(true);
    expect(canCancelDirectUpload({ status: "waiting", expiresAt: "2026-12-10T11:00:00Z" }, now)).toBe(false);
    expect(canCancelDirectUpload({ status: "completed", expiresAt: "2026-12-10T13:00:00Z" }, now)).toBe(false);
  });

  it("labels statuses and recognises filter values", () => {
    expect(directUploadLabel("timed_out")).toBe("Timed out");
    expect(isDirectUploadStatus("errored")).toBe(true);
    expect(isDirectUploadStatus("all")).toBe(false);
  });

  it("counts pages", () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
  });
});
