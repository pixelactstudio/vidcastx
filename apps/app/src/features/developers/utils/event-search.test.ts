import { describe, expect, it } from "vitest";

import { WEBHOOK_EVENT_GROUPS } from "#app/features/developers/constants/webhook-events";

import { matchingGroups } from "./event-search";

describe("matchingGroups", () => {
  it("keeps every group for an empty search", () => {
    expect(matchingGroups("  ")).toBe(WEBHOOK_EVENT_GROUPS);
  });

  it("keeps the events a name or a sentence matches, by group", () => {
    const found = matchingGroups("Ready").map((group) => [group.label, group.events.map((event) => event.type)]);
    expect(found).toEqual([
      ["Videos", ["video.ready", "video.static_renditions.ready"]],
      ["Captions, AI and accessibility", ["video.captions.ready", "video.ai.ready"]],
    ]);
    expect(matchingGroups("permanently")[0]?.events.map((event) => event.type)).toEqual(["video.deleted"]);
  });
});
