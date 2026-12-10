import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { AuthConfig } from "#app/features/auth/utils/auth-config";
import { env } from "#app/env";
import { DEFAULT_AUTH_CONFIG, parseAuthConfig } from "#app/features/auth/utils/auth-config";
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

export type { AuthConfig } from "#app/features/auth/utils/auth-config";

/**
 * The social sign-in providers the API has credentials for, whether sign-up is open, the captcha to show
 * and whether email is delivered. When the API cannot be asked, `DEFAULT_AUTH_CONFIG`.
 */
export const getAuthConfig = createServerFn({ method: "GET" }).handler(async (): Promise<AuthConfig> => {
  try {
    const response = await fetch(`${env.API_URL}/api/auth-providers`);
    if (!response.ok) {
      console.error(`auth config: the API answered ${String(response.status)}`);
      return DEFAULT_AUTH_CONFIG;
    }
    return parseAuthConfig(await response.json());
  } catch (error) {
    console.error("auth config: could not reach the API", error);
    return DEFAULT_AUTH_CONFIG;
  }
});
