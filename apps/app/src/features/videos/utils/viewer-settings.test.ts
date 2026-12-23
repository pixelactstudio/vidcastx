import { describe, expect, it } from "vitest";

import type { VideoViewerSettings } from "#app/features/videos/types";
import {
  callToActionInput,
  EMPTY_CALL_TO_ACTION,
  newCallToAction,
  viewerAccessPatch,
  viewerAccessValues,
} from "#app/features/videos/utils/viewer-settings";
import { CallToActionSchema, viewerAccessSchema } from "#app/features/videos/validator/viewer-settings-schema";

const SETTINGS: VideoViewerSettings = {
  access: "token",
  hasPassword: false,
  watchPageEnabled: null,
  embedEnabled: false,
  embedDomains: ["example.com"],
  ipAllowList: null,
  ipDenyList: null,
  callsToAction: [],
  effective: { watchPage: true, embed: false, embedDomains: ["example.com"], ipAllowList: [], ipDenyList: [] },
};

describe("viewer access form", () => {
  it("shows the video's own settings and what it leaves to the organization", () => {
    expect(viewerAccessValues(SETTINGS)).toEqual({
      access: "token",
      password: "",
      watchPage: "inherit",
      embed: "off",
      ownDomains: true,
      embedDomains: "example.com",
      ownNetworks: false,
      ipAllowList: "",
      ipDenyList: "",
    });
  });

  it("sends null for what is left to the organization, and the password only when typed", () => {
    const values = viewerAccessValues(SETTINGS);
    expect(viewerAccessPatch({ ...values, watchPage: "on", ownDomains: false })).toEqual({
      access: "token",
      watchPageEnabled: true,
      embedEnabled: false,
      embedDomains: null,
      ipAllowList: null,
      ipDenyList: null,
    });
    expect(
      viewerAccessPatch({
        ...values,
        access: "password",
        password: "s3cret",
        ownNetworks: true,
        ipDenyList: "10.0.0.1",
      }),
    ).toMatchObject({ access: "password", password: "s3cret", ipAllowList: [], ipDenyList: ["10.0.0.1"] });
  });

  it("needs a password to switch to password access, unless one is set", () => {
    const values = { ...viewerAccessValues(SETTINGS), access: "password" as const };
    expect(viewerAccessSchema(false).safeParse(values).error?.issues[0]?.message).toBe(
      "Set a password to protect the video with",
    );
    expect(viewerAccessSchema(true).safeParse(values).success).toBe(true);
    expect(viewerAccessSchema(true).safeParse({ ...values, password: "abc" }).success).toBe(false);
  });
});

describe("calls to action", () => {
  it("keeps a stored one's ID when the list is saved again", () => {
    const stored = {
      id: "cta_1",
      placement: "end" as const,
      text: "More",
      buttonLabel: "Go",
      url: "https://example.com",
      startSeconds: null,
      endSeconds: null,
    };
    expect(callToActionInput(stored)).toEqual(stored);
  });

  it("reads the overlay's times and drops them for the end screen", () => {
    const overlay = {
      ...EMPTY_CALL_TO_ACTION,
      buttonLabel: "Buy",
      url: "https://shop.example",
      start: "1:30",
      end: "",
    };
    expect(newCallToAction(overlay)).toEqual({
      placement: "overlay",
      text: "",
      buttonLabel: "Buy",
      url: "https://shop.example",
      startSeconds: 90,
      endSeconds: null,
    });
    expect(newCallToAction({ ...overlay, placement: "end", end: "2:00" })).toMatchObject({
      startSeconds: null,
      endSeconds: null,
    });
  });

  it("checks the link, the label and the overlay's window", () => {
    const base = { ...EMPTY_CALL_TO_ACTION, buttonLabel: "Buy", url: "https://shop.example", start: "10" };
    expect(CallToActionSchema.safeParse(base).success).toBe(true);
    expect(CallToActionSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(false);
    expect(CallToActionSchema.safeParse({ ...base, buttonLabel: " " }).success).toBe(false);
    expect(CallToActionSchema.safeParse({ ...base, start: "" }).error?.issues[0]?.message).toBe("Say when it appears");
    expect(CallToActionSchema.safeParse({ ...base, end: "5" }).error?.issues[0]?.message).toBe("End after it appears");
    const both = CallToActionSchema.safeParse({ ...base, start: "", end: "0:00" }).error?.issues;
    expect(both?.map((issue) => issue.message)).toEqual(["Say when it appears", "End after it appears"]);
    expect(CallToActionSchema.safeParse({ ...base, placement: "end", start: "" }).success).toBe(true);
  });
});
