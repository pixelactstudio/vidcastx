import { deliverySubject } from "@server/modules/v1/webhooks/subject";
import { describe, expect, it } from "vitest";

describe("deliverySubject", () => {
  it.each([
    ["video.ready", { id: "vid_1", title: "Keynote" }, { type: "video", id: "vid_1", title: "Keynote" }],
    [
      "abuse_report.created",
      { video: { id: "vid_1", title: "Keynote" }, report: { id: "rpt_1" } },
      { type: "video", id: "vid_1", title: "Keynote" },
    ],
    ["upload.completed", { id: "upl_1", videoId: "vid_1" }, { type: "upload", id: "upl_1", title: null }],
    [
      "live_session.ended",
      { id: "lss_1", liveStream: { id: "ls_1", name: "Town hall" } },
      { type: "live_stream", id: "ls_1", title: "Town hall" },
    ],
    [
      "simulcast_target.failed",
      { id: "sct_1", name: "Second screen" },
      { type: "simulcast_target", id: "sct_1", title: "Second screen" },
    ],
  ])("names what %s is about", (type, data, subject) => {
    expect(deliverySubject(type, { id: "evt_1", type, data })).toEqual(subject);
  });

  it("has none for a test event or an unreadable payload", () => {
    expect(deliverySubject("webhook.test", { data: { message: "Hello" } })).toBeNull();
    expect(deliverySubject("video.ready", null)).toBeNull();
  });
});
