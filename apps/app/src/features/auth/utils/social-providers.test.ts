import { describe, expect, it } from "vitest";

import { parseSocialProviders } from "./social-providers";

describe("parseSocialProviders", () => {
  it("returns the providers the server lists", () => {
    expect(parseSocialProviders({ providers: ["github", "discord"] })).toEqual(["github", "discord"]);
  });

  it("returns none when the server lists none", () => {
    expect(parseSocialProviders({ providers: [] })).toEqual([]);
  });

  it("drops providers this app has no button for", () => {
    expect(parseSocialProviders({ providers: ["github", "gitlab"] })).toEqual(["github"]);
  });

  it("returns none for a malformed body", () => {
    expect(parseSocialProviders(null)).toEqual([]);
    expect(parseSocialProviders({ providers: "github" })).toEqual([]);
    expect(parseSocialProviders({})).toEqual([]);
  });
});
