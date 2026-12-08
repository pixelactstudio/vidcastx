import { describe, expect, it } from "bun:test";

import { socialProviders } from "@vidcastx/auth";

describe("socialProviders", () => {
  it("enables no provider when nothing is configured", () => {
    expect(socialProviders({})).toEqual({});
  });

  it("enables a provider only when both its id and secret are set", () => {
    expect(socialProviders({ githubClientId: "id" })).toEqual({});
    expect(socialProviders({ githubClientSecret: "secret" })).toEqual({});
    expect(socialProviders({ githubClientId: "id", githubClientSecret: "secret" })).toEqual({
      github: { clientId: "id", clientSecret: "secret" },
    });
  });

  it("configures providers independently", () => {
    const providers = socialProviders({
      githubClientId: "gh-id",
      githubClientSecret: "gh-secret",
      discordClientId: "dc-id",
      discordClientSecret: "dc-secret",
    });
    expect(Object.keys(providers).toSorted()).toEqual(["discord", "github"]);
  });
});
