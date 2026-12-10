/**
 * Whether an organization's videos go through AI when the video itself
 * does not say. The default is yes; the organization settings (package
 * W1-K) replace this resolver with one that reads the org's own default.
 */
export type OrgAiDefault = (orgId: string) => Promise<boolean>;

const allowByDefault: OrgAiDefault = async () => Promise.resolve(true);

let orgAiDefault: OrgAiDefault = allowByDefault;

/** Install the per-organization default (organization settings), or restore "on" with no argument. */
export function setOrgAiDefault(resolver: OrgAiDefault = allowByDefault): void {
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
