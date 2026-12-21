import { inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

/** Names of the people a video's page mentions: who uploaded it and who took it down. */
export async function peopleOf(video: { uploaderId: string | null; takenDownBy: string | null }) {
  const ids = [video.uploaderId, video.takenDownBy].filter((id) => id !== null);
  const rows =
    ids.length > 0 ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ids)) : [];
  const names = new Map(rows.map((row) => [row.id, row.name]));
  const nameOf = (id: string | null) => (id === null ? null : (names.get(id) ?? null));
  return { uploadedBy: nameOf(video.uploaderId), takenDownBy: nameOf(video.takenDownBy) };
}
