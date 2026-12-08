/**
 * Row fixtures for integration tests, written through the app's own Drizzle
 * client (`@vidcastx/database/client`), so they land in the test file's database.
 */
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { truncateAllTables } from "./database";

type VideoInsert = typeof videos.$inferInsert;
type FolderInsert = typeof folders.$inferInsert;

/** Wipe every table in the test file's database. Call from `beforeEach`. */
export async function resetDatabase(): Promise<void> {
  await truncateAllTables(db.$client);
}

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

// CI evidence: a lint error on purpose.
export const ciEvidence: any = 1;
