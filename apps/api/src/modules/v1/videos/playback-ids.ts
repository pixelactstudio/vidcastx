import type { PlaybackPolicy } from "@vidcastx/database/schema/video-schema";
import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { and, asc, count, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoPlaybackIds } from "@vidcastx/database/schema/playback-schema";
import { generateId } from "@vidcastx/database/utils/id";

import {
  CreatePlaybackIdBody,
  ErrorResponse,
  PlaybackIdListResponse,
  PlaybackIdParams,
  PlaybackIdResponse,
  RevokedPlaybackIdResponse,
  VideoIdParam,
} from "./model";
import { VideoService } from "./service";

/** Most extra playback IDs one video can have at once. */
export const MAX_PLAYBACK_IDS_PER_VIDEO = 20;

interface VideoIds {
  id: string;
  playbackId: string;
  playbackPolicy: PlaybackPolicy;
  createdAt: Date;
}

/** The video's own playback ID, as the list shows it. */
function defaultId(video: VideoIds) {
  return {
    id: video.playbackId,
    policy: video.playbackPolicy,
    label: null,
    createdAt: video.createdAt,
    default: true,
  };
}

/** An extra ID's columns as the API shows them. */
const SHOWN = {
  id: videoPlaybackIds.id,
  policy: videoPlaybackIds.policy,
  label: videoPlaybackIds.label,
  createdAt: videoPlaybackIds.createdAt,
};

export const PlaybackIdService = {
  /** The video's own playback ID first, then its extra ones that are not revoked, oldest first. */
  async list(video: VideoIds) {
    const extra = await db
      .select(SHOWN)
      .from(videoPlaybackIds)
      .where(and(eq(videoPlaybackIds.videoId, video.id), isNull(videoPlaybackIds.revokedAt)))
      .orderBy(asc(videoPlaybackIds.createdAt), asc(videoPlaybackIds.id));
    return [defaultId(video), ...extra.map((row) => ({ ...row, default: false }))];
  },

  /** The policy a playback ID of `video` plays with, or null when it is none of the video's active IDs. */
  async policyOf(video: VideoIds, playbackId: string): Promise<PlaybackPolicy | null> {
    if (playbackId === video.playbackId) return video.playbackPolicy;
    const [row] = await db
      .select({ policy: videoPlaybackIds.policy })
      .from(videoPlaybackIds)
      .where(
        and(
          eq(videoPlaybackIds.id, playbackId),
          eq(videoPlaybackIds.videoId, video.id),
          isNull(videoPlaybackIds.revokedAt),
        ),
      )
      .limit(1);
    return row?.policy ?? null;
  },

  async create(video: VideoIds & { orgId: string }, policy: PlaybackPolicy, label: string | null) {
    const [active] = await db
      .select({ total: count() })
      .from(videoPlaybackIds)
      .where(and(eq(videoPlaybackIds.videoId, video.id), isNull(videoPlaybackIds.revokedAt)));
    if ((active?.total ?? 0) >= MAX_PLAYBACK_IDS_PER_VIDEO) return null;
    const [created] = await db
      .insert(videoPlaybackIds)
      .values({ id: generateId("pb"), videoId: video.id, orgId: video.orgId, policy, label })
      .returning(SHOWN);
    if (!created) throw new Error("Insert of playback ID returned no row");
    return { ...created, default: false };
  },

  /** Revoke an extra playback ID of `video`: it stops playing at once. False when it is none of them. */
  async revoke(video: VideoIds, playbackId: string): Promise<boolean> {
    const [revoked] = await db
      .update(videoPlaybackIds)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(videoPlaybackIds.id, playbackId),
          eq(videoPlaybackIds.videoId, video.id),
          isNull(videoPlaybackIds.revokedAt),
        ),
      )
      .returning({ id: videoPlaybackIds.id });
    if (!revoked) return false;
    await invalidatePlayable(playbackId);
    return true;
  },
};

/** `/videos/:id/playback-ids` (MKT-30): the video's playback IDs, each with its own policy. */
const playbackIdListController = new Elysia({ prefix: "/:id/playback-ids", name: "playback-id-list-controller" })
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function listPlaybackIds({ video }) {
      return { playbackIds: await PlaybackIdService.list(video) };
    },
    {
      detail: operation("Videos", "List a video's playback IDs", {
        description:
          "The video's own playback ID (`default: true`, with the policy its visibility sets), then its extra playback IDs, oldest first. Revoked IDs are not listed.",
      }),
      response: { 200: PlaybackIdListResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async function createPlaybackId({ video, body, principal, status }) {
      if (!canEditVideo(principal, video)) return status(403, { error: EDIT_VIDEO_FORBIDDEN });
      if (video.deletedAt) return status(409, { error: "The video is in the trash" });
      const created = await PlaybackIdService.create(video, body.policy, body.label?.trim() || null);
      if (!created) {
        return status(409, {
          error: `The video already has ${String(MAX_PLAYBACK_IDS_PER_VIDEO)} playback IDs; revoke one first`,
        });
      }
      return created;
    },
    {
      idempotent: true,
      detail: operation("Videos", "Create a playback ID", {
        description: `Adds a playback ID to the video with its own policy, so one video can play publicly in one place and only with a token in another. A \`signed\` ID needs a token minted for it: pass it as \`playbackId\` to the playback token and share link routes, or sign one with a signing key. The video's visibility does not change any extra ID. At most ${String(MAX_PLAYBACK_IDS_PER_VIDEO)} per video. Owners, admins and API keys can add one to any video; a member only to the videos they uploaded. Send an \`Idempotency-Key\` header to make retries safe.`,
      }),
      body: CreatePlaybackIdBody,
      response: {
        200: PlaybackIdResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        422: ErrorResponse,
      },
    },
  );

/** `/videos/:id/playback-ids/:playbackId`: revoke one extra playback ID. */
const playbackIdItemController = new Elysia({
  prefix: "/:id/playback-ids/:playbackId",
  name: "playback-id-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: PlaybackIdParams })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .delete(
    "/",
    async function revokePlaybackId({ video, params, principal, status }) {
      if (!canEditVideo(principal, video)) return status(403, { error: EDIT_VIDEO_FORBIDDEN });
      if (params.playbackId === video.playbackId) {
        return status(400, {
          error: "The video's own playback ID cannot be revoked; make the video private, or add another ID",
        });
      }
      if (!(await PlaybackIdService.revoke(video, params.playbackId))) {
        return status(404, { error: "Playback ID not found" });
      }
      return { status: "revoked" as const, playbackId: params.playbackId };
    },
    {
      detail: operation("Videos", "Revoke a playback ID", {
        description:
          "The playback ID stops playing at once and is never handed out again; the video and its other IDs are untouched. With CDN delivery, files the CDN already cached under the ID stay there until they are purged. The video's own playback ID cannot be revoked.",
      }),
      response: {
        200: RevokedPlaybackIdResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  );

/** Playback IDs of one video. Mounted on the video controller. */
export const playbackIdsController = new Elysia({ name: "playback-ids-controller" })
  .use(playbackIdListController)
  .use(playbackIdItemController);
