import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";

export const PROVIDER_LABELS: Record<SocialProviderId, string> = {
  google: "Google",
  github: "GitHub",
  discord: "Discord",
};
