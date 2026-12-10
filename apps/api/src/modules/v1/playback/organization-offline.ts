import { invalidatePlayable } from "./cache";
import { organizationPlaybackIds } from "./live-organization";

/**
 * Drop the cached playback lookups of every video and live stream of an
 * organization, so a deletion or a suspension stops them playing at once,
 * not when the cache expires. Lifting a suspension needs it too.
 */
export async function refreshOrganizationPlayback(orgId: string): Promise<void> {
  const playbackIds = await organizationPlaybackIds(orgId);
  await Promise.all(playbackIds.map(async (playbackId) => invalidatePlayable(playbackId)));
}
