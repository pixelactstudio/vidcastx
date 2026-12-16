import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { shareLinks } from "@vidcastx/database/schema/playback-schema";

/** Share link IDs, which are also their tokens' `jti`. Any other `jti` is the signer's own business. */
const SHARE_LINK_ID = /^shl_[0-9A-Za-z]{21}$/;

/**
 * Whether a token with this `jti` may still play `playbackId` (WEB-31): a share link's token only
 * while its link exists, is not revoked and is for that playback ID. Tokens that are not share links
 * (no `jti`, or one the organization's own servers chose) are not affected.
 */
export async function shareLinkAllows(jti: string | undefined, playbackId: string): Promise<boolean> {
  if (jti === undefined || !SHARE_LINK_ID.test(jti)) return true;
  const [link] = await db
    .select({ id: shareLinks.id })
    .from(shareLinks)
    .where(and(eq(shareLinks.id, jti), eq(shareLinks.playbackId, playbackId), isNull(shareLinks.revokedAt)))
    .limit(1);
  return link !== undefined;
}
