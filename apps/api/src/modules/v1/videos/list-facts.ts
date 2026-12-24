import { and, eq, inArray, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import { stillUrl } from "./presenter";

/** What a list shows of a video it knows by its ID: poster, length and date. A deleted video is missing. */
export async function listFacts(videoIds: readonly string[]) {
  const rows = await db
    .select({
      id: videos.id,
      duration: videos.duration,
      createdAt: videos.createdAt,
      playbackId: videos.playbackId,
      playbackPolicy: videos.playbackPolicy,
      deletedAt: videos.deletedAt,
      posterKey: assets.storageKey,
    })
    .from(videos)
    .leftJoin(assets, and(eq(assets.videoId, videos.id), eq(assets.type, "thumbnail"), isNull(assets.deletedAt)))
    .where(inArray(videos.id, [...videoIds]));
  const entries = await Promise.all(
    rows.map(async ({ id, duration, createdAt, posterKey, ...video }) => {
      const poster = posterKey === null ? undefined : { storageKey: posterKey };
      return [id, { duration, createdAt, thumbnailUrl: await stillUrl(video, poster, "thumbnail") }] as const;
    }),
  );
  return new Map(entries);
}
