import { describe, expect, it } from "vitest";

import type { UploadStatus } from "./upload-state";
import { uploadAnnouncement } from "./upload-announcement";

const item = (status: UploadStatus, error: string | null = null) => ({ id: "u1", title: "Keynote", status, error });

describe("uploadAnnouncement (WEB-18)", () => {
  it("announces start, completion, failure and cancelling", () => {
    expect(uploadAnnouncement(new Map([["u1", "creating"]]), [item("uploading")])).toBe("Uploading Keynote.");
    expect(uploadAnnouncement(new Map([["u1", "uploading"]]), [item("complete")])).toBe(
      "Keynote uploaded. Processing has started.",
    );
    expect(uploadAnnouncement(new Map([["u1", "uploading"]]), [item("error", "Network lost")])).toBe(
      "Keynote failed to upload: Network lost.",
    );
    expect(uploadAnnouncement(new Map([["u1", "queued"]]), [item("cancelled")])).toBe("Keynote cancelled.");
  });

  it("stays silent while nothing changed or only progress moved", () => {
    expect(uploadAnnouncement(new Map([["u1", "uploading"]]), [item("uploading")])).toBe("");
    expect(uploadAnnouncement(new Map(), [item("queued")])).toBe("");
  });
});
