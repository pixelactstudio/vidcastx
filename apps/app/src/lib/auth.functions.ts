import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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
