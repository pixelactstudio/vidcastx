import { Elysia, t } from "elysia";

import { socialProviders } from "@vidcastx/auth";

import { env } from "../../env";

type ProviderCredentials = Parameters<typeof socialProviders>[0];

const ProvidersResponse = t.Object({ providers: t.Array(t.UnionEnum(["github", "discord"])) });

const envCredentials: ProviderCredentials = {
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  discordClientId: env.DISCORD_CLIENT_ID,
  discordClientSecret: env.DISCORD_CLIENT_SECRET,
};

/**
 * `GET /api/auth-providers`: which social sign-in providers this server has
 * credentials for, so the web app only offers buttons that can work. Public
 * (it runs before sign-in) and hidden from the OpenAPI document, like the
 * health probes: it is a deployment detail, not part of the developer API.
 */
export function createAuthProvidersController(credentials: ProviderCredentials = envCredentials) {
  return new Elysia({ name: "auth-providers-controller" }).get(
    "/api/auth-providers",
    function authProviders() {
      const providers: ("github" | "discord")[] = [];
      const enabled = socialProviders(credentials);
      if (enabled.github) providers.push("github");
      if (enabled.discord) providers.push("discord");
      return { providers };
    },
    { detail: { hide: true }, response: { 200: ProvidersResponse } },
  );
}

export const authProvidersController = createAuthProvidersController();
