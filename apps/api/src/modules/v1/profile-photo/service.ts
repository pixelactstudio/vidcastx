import { auth } from "@server/auth/server";
import { env } from "@server/env";
import { NOT_AN_IMAGE, readImageFile } from "@server/lib/image-file";
import { objectStorage } from "@server/lib/object-storage";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { generateId } from "@vidcastx/database/utils/id";

export const MAX_PHOTO_MB = 5;

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Every photo of one person; the account purge deletes it. */
export function avatarPrefix(userId: string): string {
  return `avatars/${userId}/`;
}

function photoUrl(userId: string, file: string): string {
  return `${env.API_PUBLIC_URL}/api/v1/avatars/${userId}/${file}`;
}

/** The stored object behind the current image, when it is a photo uploaded here (not a provider's). */
async function storedKeyOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ image: user.image }).from(user).where(eq(user.id, userId)).limit(1);
  const prefix = photoUrl(userId, "");
  return row?.image?.startsWith(prefix) ? `${avatarPrefix(userId)}${row.image.slice(prefix.length)}` : null;
}

export const ProfilePhotoService = {
  async save(userId: string, file: Blob, headers: Headers) {
    const image = await readImageFile(file);
    if (!image) return { ok: false as const, error: NOT_AN_IMAGE };
    const previous = await storedKeyOf(userId);
    const name = `${generateId("img")}.${image.extension}`;
    await objectStorage().writeObject(`${avatarPrefix(userId)}${name}`, image.bytes, image.type);
    const url = photoUrl(userId, name);
    // Through Better Auth, so the sessions cached in Redis show the new photo too.
    await auth.api.updateUser({ body: { image: url }, headers });
    if (previous) await objectStorage().deleteObject(previous);
    return { ok: true as const, image: url };
  },

  async remove(userId: string, headers: Headers): Promise<void> {
    const previous = await storedKeyOf(userId);
    await auth.api.updateUser({ body: { image: null }, headers });
    if (previous) await objectStorage().deleteObject(previous);
  },

  async read(userId: string, file: string) {
    const bytes = await objectStorage().readBytes(`${avatarPrefix(userId)}${file}`);
    if (!bytes) return null;
    return { bytes, type: CONTENT_TYPES[file.slice(file.lastIndexOf(".") + 1)] ?? "application/octet-stream" };
  },
};
