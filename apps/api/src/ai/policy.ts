import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";

/**
 * Whether an organization's videos go through AI when the video itself
 * does not say: the organization's own setting (Settings → Defaults).
 */
export type OrgAiDefault = (orgId: string) => Promise<boolean>;

async function fromOrgSettings(orgId: string): Promise<boolean> {
  const { ai } = await resolveOrgDefaults(orgId);
  return ai.enabled;
}

let orgAiDefault: OrgAiDefault = fromOrgSettings;

/** Replace the per-organization default, or restore the organization settings with no argument. */
export function setOrgAiDefault(resolver: OrgAiDefault = fromOrgSettings): void {
  orgAiDefault = resolver;
}

/**
 * True when AI may process the video: its own `aiEnabled` when set, else
 * its organization's default. False keeps its audio and text away from
 * every provider, automatic runs and requests alike.
 */
export async function aiAllowedFor(video: { orgId: string; aiEnabled: boolean | null }): Promise<boolean> {
  return video.aiEnabled ?? orgAiDefault(video.orgId);
}
