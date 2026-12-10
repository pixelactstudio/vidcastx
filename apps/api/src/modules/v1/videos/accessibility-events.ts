
import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { accessibilityCompleteSql } from "./accessibility-sql";
import { emitVideoEvent } from "./events";


/** Whether the video's accessibility is complete now; null when it is gone. */
async function isComplete(videoId: string): Promise<boolean | null> {
  const [row] = await db
    .select({ complete: accessibilityCompleteSql().mapWith(Boolean) })
    .from(videos)
    .where(eq(videos.id, videoId))
    .limit(1);
  return row ? row.complete : null;
}

/**
 * Run `change` (a caption or audio description change) and tell webhook endpoints when it moved
 * the video's accessibility (MKT-11): `video.accessibility.incomplete` when a complete video fell
 * out of compliance (its reviewed captions were deleted or replaced by machine ones),
 * `video.accessibility.complete` when it became complete.
 */
export async function trackAccessibility<T>(videoId: string, change: () => Promise<T>): Promise<T> {
  const before = await isComplete(videoId);
  const result = await change();
  const after = await isComplete(videoId);
  if (before !== null && after !== null && before !== after) {
    await emitVideoEvent(after ? "video.accessibility.complete" : "video.accessibility.incomplete", videoId);
  }
  return result;
}

