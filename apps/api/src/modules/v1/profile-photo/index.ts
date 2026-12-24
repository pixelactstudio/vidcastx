import { sessionAccess } from "@server/auth/session";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { MAX_PHOTO_MB, ProfilePhotoService } from "./service";

const ErrorResponse = t.Object({ error: t.String() });

const PhotoBody = t.Object({
  image: t.File({
    maxSize: MAX_PHOTO_MB * 1024 * 1024,
    description: `A JPEG, PNG or WebP image of at most ${String(MAX_PHOTO_MB)} MB, sent as \`multipart/form-data\``,
  }),
});

const PhotoParams = t.Object({
  userId: t.String({ pattern: "^[A-Za-z0-9_-]{1,64}$" }),
  file: t.String({ pattern: String.raw`^[A-Za-z0-9_-]{1,64}\.(jpg|png|webp)$` }),
});

/** The signed-in person's own profile photo, shown wherever their name is. */
export const profilePhotoController = new Elysia({ prefix: "/me/photo", name: "profile-photo-controller" })
  .use(sessionAccess)
  .guard({ signedIn: true })
  .post(
    "/",
    async function uploadProfilePhoto({ body, signedIn, request, status }) {
      const result = await ProfilePhotoService.save(signedIn.user.id, body.image, request.headers);
      if (!result.ok) return status(400, { error: result.error });
      return { image: result.image };
    },
    {
      detail: operation("Organization", "Upload your profile photo", {
        auth: "session",
        description: "Replaces the photo member lists and menus show.",
      }),
      body: PhotoBody,
      response: { 200: t.Object({ image: t.String() }), 400: ErrorResponse, 401: ErrorResponse },
    },
  )
  .delete(
    "/",
    async function removeProfilePhoto({ signedIn, request }) {
      await ProfilePhotoService.remove(signedIn.user.id, request.headers);
      return { image: null };
    },
    {
      detail: operation("Organization", "Remove your profile photo", { auth: "session" }),
      response: { 200: t.Object({ image: t.Null() }), 401: ErrorResponse },
    },
  );

/**
 * The photos themselves, from the private bucket. Public, like any avatar an
 * `<img>` loads from another origin; the file name is random.
 */
export const avatarController = new Elysia({ prefix: "/avatars", name: "avatar-controller" }).get(
  "/:userId/:file",
  async function getAvatar({ params, status }) {
    const photo = await ProfilePhotoService.read(params.userId, params.file);
    if (!photo) return status(404, { error: "Not found" });
    return new Response(new Uint8Array(photo.bytes), {
      headers: { "content-type": photo.type, "cache-control": "public, max-age=31536000, immutable" },
    });
  },
  {
    detail: operation("Organization", "Get a profile photo", { auth: "public" }),
    params: PhotoParams,
    response: { 404: ErrorResponse },
  },
);
