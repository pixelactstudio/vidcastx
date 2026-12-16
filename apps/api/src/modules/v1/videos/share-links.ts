import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { and, desc, eq, gt, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { shareLinks } from "@vidcastx/database/schema/playback-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { resolveOrgDefaults } from "../organization-settings/service";
import { playbackTokenTtl } from "../playback/settings";
import { signPlaybackToken } from "../playback/token";
import {
  CreatedShareLinkResponse,
  CreateShareLinkBody,
  ErrorResponse,
  RevokedShareLinksResponse,
  ShareLinkListResponse,
  ShareLinkParams,
  VideoIdParam,
} from "./model";
import { PlaybackIdService } from "./playback-ids";
import { VideoService } from "./service";

const publicColumns = {
  id: shareLinks.id,
  playbackId: shareLinks.playbackId,
  label: shareLinks.label,
  expiresAt: shareLinks.expiresAt,
  revokedAt: shareLinks.revokedAt,
  createdAt: shareLinks.createdAt,
};

/** Links of `videoId` that have not expired, newest first, or the one `linkId` names. */
async function findLinks(videoId: string, linkId?: string) {
  const unexpired = and(eq(shareLinks.videoId, videoId), gt(shareLinks.expiresAt, new Date()));
  const rows = await db
    .select({ ...publicColumns, creatorName: user.name, creatorEmail: user.email })
    .from(shareLinks)
    .leftJoin(user, eq(user.id, shareLinks.createdBy))
    .where(linkId === undefined ? unexpired : and(eq(shareLinks.videoId, videoId), eq(shareLinks.id, linkId)))
    .orderBy(desc(shareLinks.createdAt), desc(shareLinks.id));
  return rows.map(({ creatorName, creatorEmail, ...link }) => ({
    ...link,
    createdBy: creatorName !== null && creatorEmail !== null ? { name: creatorName, email: creatorEmail } : null,
  }));
}

/** `/videos/:id/share-links` (WEB-31): signed links that can be listed and revoked before they expire. */
const shareLinkListController = new Elysia({ prefix: "/:id/share-links", name: "share-link-list-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function listShareLinks({ video }) {
      return { shareLinks: await findLinks(video.id) };
    },
    {
      detail: operation("Videos", "List a video's share links", {
        description:
          "The video's signed share links that have not expired yet, newest first, revoked ones included (`revokedAt`). The tokens themselves are never listed.",
      }),
      response: { 200: ShareLinkListResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async function createShareLink({ video, body, principal, status }) {
      if (video.deletedAt) return status(409, { error: "The video is in the trash" });
      const playbackId = body?.playbackId ?? video.playbackId;
      if ((await PlaybackIdService.policyOf(video, playbackId)) === null) {
        return status(400, { error: "playbackId is not one of the video's playback IDs" });
      }
      const lifetime = playbackTokenTtl(
        body?.ttlSeconds,
        (await resolveOrgDefaults(video.orgId)).playbackTokenTtlSeconds,
      );
      if (!lifetime.ok) return status(400, { error: lifetime.error });

      const id = generateId("shl");
      const now = new Date();
      const { token, expiresAt } = await signPlaybackToken(playbackId, lifetime.ttlSeconds, now, { jti: id });
      const label = body?.label?.trim();
      await db.insert(shareLinks).values({
        id,
        orgId: video.orgId,
        videoId: video.id,
        playbackId,
        label: label === undefined || label === "" ? null : label,
        expiresAt,
        createdBy: principal.userId,
        createdAt: now,
      });
      const [link] = await findLinks(video.id, id);
      if (!link) throw new Error("Insert of share link returned no row");
      return { ...link, token };
    },
    {
      idempotent: true,
      detail: operation("Videos", "Create a share link", {
        description:
          "Mints a playback token like `POST /videos/{id}/playback-token`, and records it as a share link that can be listed and revoked until it expires. Add the token to a watch or embed URL as `?token=`; it is returned only here. Pass `playbackId` for one of the video's extra playback IDs. Any member of the organization can create one. Send an `Idempotency-Key` header to make retries safe.",
      }),
      body: CreateShareLinkBody,
      response: {
        200: CreatedShareLinkResponse,
        400: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        422: ErrorResponse,
      },
    },
  )

  .delete(
    "/",
    async function revokeAllShareLinks({ video }) {
      const revoked = await db
        .update(shareLinks)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(shareLinks.videoId, video.id), isNull(shareLinks.revokedAt), gt(shareLinks.expiresAt, new Date())),
        )
        .returning({ id: shareLinks.id });
      return { status: "revoked" as const, revoked: revoked.length };
    },
    {
      detail: operation("Videos", "Revoke all of a video's share links", {
        description:
          "Every share link of the video stops playing at once. Playback tokens minted without a share link (`/playback-token`, or signed with a signing key) are not affected.",
      }),
      response: { 200: RevokedShareLinksResponse, 404: ErrorResponse },
    },
  );

/** `/videos/:id/share-links/:linkId`: revoke one link. */
const shareLinkItemController = new Elysia({
  prefix: "/:id/share-links/:linkId",
  name: "share-link-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: ShareLinkParams })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .delete(
    "/",
    async function revokeShareLink({ video, params, status }) {
      const [link] = await findLinks(video.id, params.linkId);
      if (!link) return status(404, { error: "Share link not found" });
      await db
        .update(shareLinks)
        .set({ revokedAt: new Date() })
        .where(and(eq(shareLinks.id, link.id), isNull(shareLinks.revokedAt)));
      return { status: "revoked" as const, revoked: link.revokedAt === null ? 1 : 0 };
    },
    {
      detail: operation("Videos", "Revoke a share link", {
        description:
          "The link stops playing at once, on the watch page, the embed and every playback URL. With CDN delivery, segments the CDN already cached for it may still be served until their token time runs out. Idempotent.",
      }),
      response: { 200: RevokedShareLinksResponse, 404: ErrorResponse },
    },
  );

/** Share links of one video. Mounted on the video controller. */
export const shareLinksController = new Elysia({ name: "share-links-controller" })
  .use(shareLinkListController)
  .use(shareLinkItemController);
