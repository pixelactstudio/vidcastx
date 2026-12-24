import { eq, inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { notificationPreferences } from "@vidcastx/database/schema/notification-schema";

/** The product emails a person can turn on or off (CFGO-11). */
export const NOTIFICATION_KINDS = [
  "videoFailed",
  "videoReady",
  "recordingReady",
  "memberJoined",
  "reviewRequests",
  "weeklySummary",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationPreferences = Record<NotificationKind, boolean>;

/** What a person gets before they change anything: the column defaults. */
export const DEFAULT_PREFERENCES: NotificationPreferences = {
  videoFailed: true,
  videoReady: false,
  recordingReady: true,
  memberJoined: true,
  reviewRequests: true,
  weeklySummary: false,
};

function present(row: typeof notificationPreferences.$inferSelect | undefined): NotificationPreferences {
  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    videoFailed: row.videoFailed,
    videoReady: row.videoReady,
    recordingReady: row.recordingReady,
    memberJoined: row.memberJoined,
    reviewRequests: row.reviewRequests,
    weeklySummary: row.weeklySummary,
  };
}

export async function preferencesOf(userId: string): Promise<NotificationPreferences> {
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  return present(row);
}

/** Change some of a person's preferences; the others keep their value. */
export async function updatePreferences(
  userId: string,
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  if (Object.keys(patch).length === 0) return preferencesOf(userId);
  const [row] = await db
    .insert(notificationPreferences)
    .values({ userId, ...DEFAULT_PREFERENCES, ...patch })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: { ...patch, updatedAt: new Date() } })
    .returning();
  return present(row);
}

/** Of `userIds`, the people who want `kind`: the ones with it on, and everyone without a row when it is on by default. */
export async function wantingNotification(userIds: readonly string[], kind: NotificationKind): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select()
    .from(notificationPreferences)
    .where(inArray(notificationPreferences.userId, [...userIds]));
  const stored = new Map(rows.map((row) => [row.userId, present(row)]));
  return new Set(userIds.filter((id) => (stored.get(id) ?? DEFAULT_PREFERENCES)[kind]));
}
