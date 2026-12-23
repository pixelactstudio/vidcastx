import { describe, expect, it, test } from "vitest";

import { actionLabel, actorName, daysAgoDate, detailsText } from "#app/features/audit-log/utils/audit-format";

describe("actionLabel", () => {
  test("turns the dotted verb into words", () => {
    expect(actionLabel("member.role_changed")).toBe("Member role changed");
    expect(actionLabel("api_key.created")).toBe("Api key created");
  });

  test("keeps an action with no words as it is", () => {
    expect(actionLabel("..")).toBe("..");
  });
});

describe("detailsText", () => {
  test("joins the details on one line", () => {
    expect(detailsText({ from: "member", to: "admin", restricted: true, reason: null, count: 3 })).toBe(
      "from: member · to: admin · restricted: yes · reason: none · count: 3",
    );
  });

  test("is empty without details", () => {
    expect(detailsText({})).toBe("");
  });
});

describe("actors and periods", () => {
  it("names an actor without the address", () => {
    expect(actorName("Maya Chen <maya@acme.test>")).toBe("Maya Chen");
    expect(actorName("CI (vcx_live_ab…)")).toBe("CI (vcx_live_ab…)");
  });

  it("counts days back from now", () => {
    expect(daysAgoDate(30, Date.parse("2026-12-31T12:00:00Z"))).toBe("2026-12-01");
  });
});
