import { describe, expect, it } from "vitest";

import {
  canCancelDirectUpload,
  directUploadBadge,
  directUploadLabel,
  isDirectUploadStatus,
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

  it("badges each status", () => {
    expect(directUploadBadge("waiting")).toEqual({ label: "Waiting for file", variant: "warning" });
    expect(directUploadBadge("completed")).toEqual({ label: "Asset created", variant: "success" });
  });
});
