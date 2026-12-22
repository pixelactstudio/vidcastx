import { describe, expect, it } from "vitest";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { WEBHOOK_EVENT_GROUPS, WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import {
  emptyWebhookForm,
  toggleEvent,
  toWebhookBody,
  webhookFormFromEndpoint,
} from "#app/features/developers/utils/webhook-form";
import { WebhookFormSchema } from "#app/features/developers/validator/developers-schema";

const endpoint: WebhookEndpoint = {
  id: "wh_1",
  url: "https://example.com/hook",
  description: "Production",
  enabled: false,
  events: ["video.ready", "video.failed"],
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
  consecutiveFailures: 0,
  failingSince: null,
  disabledReason: null,
  successRate24h: null,
  retrying: 0,
  lastDeliveryAt: null,
};

describe("emptyWebhookForm", () => {
  it("starts enabled and subscribed to everything", () => {
    expect(emptyWebhookForm()).toEqual({
      url: "",
      description: "",
      enabled: true,
      filterEvents: false,
      events: [],
      keptFilters: [],
    });
  });
});

describe("webhookFormFromEndpoint", () => {
  it("shows a filtered endpoint with its events ticked", () => {
    expect(webhookFormFromEndpoint(endpoint)).toEqual({
      url: "https://example.com/hook",
      description: "Production",
      enabled: false,
      filterEvents: true,
      events: ["video.ready", "video.failed"],
      keptFilters: [],
    });
  });

  it("ticks every event a wildcard covers", () => {
    const form = webhookFormFromEndpoint({ ...endpoint, events: ["video.ai.*"] });
    expect(form.events).toEqual(["video.ai.ready", "video.ai.failed"]);
  });

  it("treats an empty filter as every event", () => {
    const form = webhookFormFromEndpoint({ ...endpoint, events: [], description: null });
    expect(form.filterEvents).toBe(false);
    expect(form.events).toEqual([]);
    expect(form.description).toBe("");
  });

  it.each([
    ["a wildcard", ["video.*"]],
    ["a wildcard next to an event", ["video.*", "upload.completed"]],
    ["an event this version does not know", ["video.ready", "video.exploded"]],
    ["only events this version does not know", ["video.exploded"]],
  ])("saves an endpoint with %s unchanged", (_name, events) => {
    const form = webhookFormFromEndpoint({ ...endpoint, events });
    expect(form.filterEvents).toBe(true);
    expect(toWebhookBody(form).events.toSorted()).toEqual(events.toSorted());
  });
});

describe("toWebhookBody", () => {
  it("sends the chosen events when filtering", () => {
    const body = toWebhookBody({
      ...emptyWebhookForm(),
      url: " https://a.test/x ",
      filterEvents: true,
      events: ["video.ready"],
    });
    expect(body).toEqual({ url: "https://a.test/x", description: null, enabled: true, events: ["video.ready"] });
  });

  it("replaces a wildcard by the events left once one of them is unticked", () => {
    const form = webhookFormFromEndpoint({ ...endpoint, events: ["video.ai.*", "video.exploded"] });
    const body = toWebhookBody({ ...form, events: toggleEvent(form.events, "video.ai.failed", false) });
    expect(body.events).toEqual(["video.exploded", "video.ai.ready"]);
  });

  it("sends an empty filter for every event, ignoring leftover ticks", () => {
    const body = toWebhookBody({ ...emptyWebhookForm(), url: "https://a.test/x", events: ["video.ready"] });
    expect(body.events).toEqual([]);
  });

  it("sends a trimmed description, or null to clear it", () => {
    expect(toWebhookBody({ ...emptyWebhookForm(), url: "https://a.test", description: "  Prod  " }).description).toBe(
      "Prod",
    );
    expect(toWebhookBody({ ...emptyWebhookForm(), url: "https://a.test", description: "   " }).description).toBeNull();
  });
});

describe("toggleEvent", () => {
  it("adds and removes an event, keeping the API's order", () => {
    expect(toggleEvent(["video.failed"], "video.ready", true)).toEqual(["video.ready", "video.failed"]);
    expect(toggleEvent(["video.ready", "video.failed"], "video.ready", false)).toEqual(["video.failed"]);
  });

  it("does not add twice", () => {
    expect(toggleEvent(["video.ready"], "video.ready", true)).toEqual(["video.ready"]);
  });
});

describe("WebhookFormSchema", () => {
  const form = { ...emptyWebhookForm(), url: "https://a.test/x", filterEvents: true };

  it("refuses a filter that keeps nothing, which the API would read as every event", () => {
    expect(WebhookFormSchema.safeParse({ ...form, keptFilters: ["video.ai.*"] }).success).toBe(false);
  });

  it("accepts an endpoint that only filters for an event this version does not know", () => {
    expect(WebhookFormSchema.safeParse({ ...form, keptFilters: ["video.exploded"] }).success).toBe(true);
  });
});

describe("WEBHOOK_EVENT_GROUPS", () => {
  it("lists the 43 events once", () => {
    expect(WEBHOOK_EVENT_TYPES).toHaveLength(43);
    expect(new Set(WEBHOOK_EVENT_TYPES).size).toBe(43);
    expect(WEBHOOK_EVENT_GROUPS.map((group) => group.events.length)).toEqual([11, 6, 4, 5, 9, 8]);
  });
});
