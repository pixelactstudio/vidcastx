import { describe, expect, test } from "vitest";

import { breadcrumbsFor } from "#app/features/shell/utils/breadcrumbs";

describe("breadcrumbsFor", () => {
  test("puts settings pages under Settings", () => {
    expect(breadcrumbsFor("/settings/organization", "Acme").map((crumb) => crumb.label)).toEqual([
      "Settings",
      "General",
    ]);
    expect(breadcrumbsFor("/members", "Acme").map((crumb) => crumb.label)).toEqual(["Settings", "Members"]);
  });

  test("puts Home and Search under the organization", () => {
    expect(breadcrumbsFor("/home", "Acme").map((crumb) => crumb.label)).toEqual(["Acme", "Home"]);
  });

  test("puts other pages under their sidebar section, including their sub-pages", () => {
    expect(breadcrumbsFor("/developers/api-keys", "Acme").map((crumb) => crumb.label)).toEqual([
      "Developers",
      "API keys",
    ]);
    expect(breadcrumbsFor("/live/ls_1", "Acme").map((crumb) => crumb.label)).toEqual(["Media", "Live streams"]);
  });

  test("falls back to the organization alone", () => {
    expect(breadcrumbsFor("/nowhere", "Acme")).toEqual([{ label: "Acme" }]);
  });
});
