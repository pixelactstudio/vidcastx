import type { SQL } from "@vidcastx/database";

import { eq, isNotNull, notInArray, or } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

/**
 * Only rows of organizations that are neither being deleted nor suspended:
 * a deleted organization's videos and live streams stop playing at once,
 * long before the purge removes them, and a suspended one's until an
 * instance administrator lifts the suspension.
 */
export function inLiveOrganization(orgId: typeof videos.orgId | typeof liveStreams.orgId): SQL {
  return notInArray(
    orgId,
    db
      .select({ id: organization.id })
      .from(organization)
      .where(or(isNotNull(organization.deletedAt), isNotNull(organization.suspendedAt))),
  );
}

/** Every playback ID of an organization's videos and live streams, to drop their cached lookups. */
export async function organizationPlaybackIds(orgId: string): Promise<string[]> {
  const [videoRows, streamRows] = await Promise.all([
    db.select({ playbackId: videos.playbackId }).from(videos).where(eq(videos.orgId, orgId)),
    db.select({ playbackId: liveStreams.playbackId }).from(liveStreams).where(eq(liveStreams.orgId, orgId)),
  ]);
  return [...videoRows, ...streamRows].map((row) => row.playbackId);
}
