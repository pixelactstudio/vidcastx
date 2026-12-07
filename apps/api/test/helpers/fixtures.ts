import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

type VideoInsert = typeof videos.$inferInsert;
type FolderInsert = typeof folders.$inferInsert;

/** Insert a video row directly (test setup only). */
export async function insertVideo(orgId: string, overrides: Partial<VideoInsert> = {}) {
  const id = overrides.id ?? generateId("vid");
  const [row] = await db
    .insert(videos)
    .values({ id, orgId, title: "Fixture video", masterAccessUrl: `raw/${orgId}/${id}.mp4`, ...overrides })
    .returning();
  if (!row) throw new Error("failed to insert video fixture");
  return row;
}

export async function insertAsset(videoId: string, type: (typeof assets.$inferInsert)["type"], storageKey: string) {
  await db.insert(assets).values({ videoId, type, storageKey });
}

export async function insertFolder(orgId: string, overrides: Partial<FolderInsert> = {}) {
  const [row] = await db
    .insert(folders)
    .values({ orgId, name: "Fixture folder", ...overrides })
    .returning();
  if (!row) throw new Error("failed to insert folder fixture");
  return row;
}

export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}
