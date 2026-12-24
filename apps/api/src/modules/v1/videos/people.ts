import { inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

/** Names by user id; people who no longer have an account are absent. */
export async function userNames(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const known = [...new Set(ids.filter((id) => id !== null))];
  if (known.length === 0) return new Map();
  const rows = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, known));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** Names of the people a video's page mentions: who uploaded it and who took it down. */
export async function peopleOf(video: { uploaderId: string | null; takenDownBy: string | null }) {
  const names = await userNames([video.uploaderId, video.takenDownBy]);
  const nameOf = (id: string | null) => (id === null ? null : (names.get(id) ?? null));
  return { uploadedBy: nameOf(video.uploaderId), takenDownBy: nameOf(video.takenDownBy) };
}
