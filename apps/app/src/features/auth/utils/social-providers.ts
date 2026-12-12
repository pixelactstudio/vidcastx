import { z } from "zod";

export const SOCIAL_PROVIDERS = ["google", "github", "discord"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

const ProvidersBodySchema = z.object({ providers: z.array(z.string()) });

function isSocialProvider(value: string): value is SocialProvider {
  return (SOCIAL_PROVIDERS as readonly string[]).includes(value);
}

/** The providers in the API's `/api/auth-providers` answer that this app has a button for. */
export function parseSocialProviders(body: unknown): SocialProvider[] {
  const parsed = ProvidersBodySchema.safeParse(body);
  return parsed.success ? parsed.data.providers.filter(isSocialProvider) : [];
}
