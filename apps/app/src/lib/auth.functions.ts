import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { env } from "#app/env";
import { parseSocialProviders } from "#app/features/auth/utils/social-providers";
import { authApiGet } from "#app/lib/auth-fetch.server";

const SessionPayloadSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullish(),
    emailVerified: z.boolean(),
    hasOrganization: z.boolean(),
  }),
  session: z.object({
    id: z.string(),
    activeOrganizationId: z.string().nullish(),
  }),
});

/** What the app needs to know about the signed-in user. */
export type AppSession = z.infer<typeof SessionPayloadSchema>;

/** The current session, or `null` when signed out. */
export const getSession = createServerFn({ method: "GET" }).handler(async (): Promise<AppSession | null> => {
  return authApiGet("/api/auth/get-session", SessionPayloadSchema);
});

/**
 * The social sign-in providers the API has credentials for. When the API cannot be asked, no provider is
 * offered: email and password still works, and a button that cannot succeed is worse than none.
 */
export const getSocialProviders = createServerFn({ method: "GET" }).handler(async (): Promise<SocialProvider[]> => {
  try {
    const response = await fetch(`${env.API_URL}/api/auth-providers`);
    if (!response.ok) {
      console.error(`social providers: the API answered ${String(response.status)}`);
      return [];
    }
    return parseSocialProviders(await response.json());
  } catch (error) {
    console.error("social providers: could not reach the API", error);
    return [];
  }
});
