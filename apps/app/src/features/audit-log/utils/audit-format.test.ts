import { describe, expect, it, test } from "vitest";

import {
  actionLabel,
  actorName,
  daysAgoDate,
  detailsSentence,
  formatWhen,
} from "#app/features/audit-log/utils/audit-format";

describe("actionLabel", () => {
  test("names the actions the API records", () => {
    expect(actionLabel("member.role_changed")).toBe("Member role changed");
    expect(actionLabel("api_key.created")).toBe("API key created");
    expect(actionLabel("video.trashed")).toBe("Video moved to the trash");
  });

  test("reads any other action as its words, and keeps one without words", () => {
    expect(actionLabel("thing.was_done")).toBe("Thing was done");
    expect(actionLabel("..")).toBe("..");
  });
});

describe("detailsSentence", () => {
  test("names the folders a video moved between", () => {
    expect(detailsSentence("video.moved", { from: null, to: "fld_1" }, { fld_1: "Launch" })).toBe(
      "from no folder to Launch",
    );
    expect(detailsSentence("video.moved", { from: "fld_gone", to: "fld_1" }, { fld_1: "Launch" })).toBe(
      "from a deleted folder or video to Launch",
    );
  });

  test("says which settings changed in words", () => {
    expect(
      detailsSentence(
        "organization.settings_changed",
        { changed: "aiEnabled,defaultMp4Support,trashRetentionDays" },
        {},
      ),
    ).toBe("AI enabled, default MP4 support, trash retention days");
  });

  test("says what a few actions mean", () => {
    expect(
      detailsSentence("member.folder_access_changed", { restricted: true, folders: "Schools, Talks" }, {}),
    ).toBe("limited to Schools, Talks");
    expect(detailsSentence("member.folder_access_changed", { restricted: false, folders: "" }, {})).toBe(
      "every folder",
    );
    expect(detailsSentence("organization.export_requested", { exportId: "exp_1" }, {})).toBe("everything");
    expect(detailsSentence("video.legal_hold_placed", { videos: 1 }, {})).toBe("1 video held");
    expect(detailsSentence("member.joined", { role: "viewer" }, {})).toBe("as viewer");
  });

  test("keeps every other detail, and is empty without any", () => {
    expect(
      detailsSentence(
        "webhook.secret_rotated",
        { from: "member", to: "admin", overlapSeconds: 3600, legalHold: true },
        {},
      ),
    ).toBe("from member to admin · overlap seconds: 3600 · legal hold: yes");
    expect(detailsSentence("video.deleted", {}, {})).toBe("");
  });
});

describe("actors and times", () => {
  it("names an actor without the address", () => {
    expect(actorName("Maya Chen <maya@acme.test>")).toBe("Maya Chen");
    expect(actorName("CI (vcx_live_ab…)")).toBe("CI (vcx_live_ab…)");
  });

  it("dates an event as far as it needs", () => {
    const now = new Date(2026, 11, 8, 18, 0);
    expect(formatWhen(new Date(2026, 11, 8, 13, 52), now)).toMatch(/^1:52\sPM$/);
    expect(formatWhen(new Date(2026, 11, 7, 16, 18), now)).toMatch(/^Dec 7, 4:18\sPM$/);
    expect(formatWhen(new Date(2025, 10, 20, 17, 6), now)).toMatch(/^Nov 20, 2025, 5:06\sPM$/);
  });

  it("counts days back from now", () => {
    expect(daysAgoDate(30, Date.parse("2026-12-31T12:00:00Z"))).toBe("2026-12-01");
  });
});
