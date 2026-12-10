import { accessControl } from "@server/auth";
import { canEditVideo, EDIT_VIDEO_FORBIDDEN } from "@server/auth/principal";
import { auth } from "@server/auth/server";
import { VideoIdParam } from "@server/modules/v1/videos/model";
import { VideoService } from "@server/modules/v1/videos/service";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import {
  ErrorResponse,
  UpdateVideoViewerSettingsBody,
  VideoViewerSettingsResponse,
  ViewerTokenResponse,
} from "./model";
import { ViewerAccessService } from "./service";

/**
 * `/videos/:id/viewer-settings`: who may watch a video and where (password, members only, embed
 * domains, IP rules), whether it has a watch page and embed, and its calls to action. Every member
 * reads them; whoever may edit the video changes them.
 */
export const videoViewerSettingsController = new Elysia({
  prefix: "/videos/:id/viewer-settings",
  name: "video-viewer-settings-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: VideoIdParam })
  .resolve(async ({ params, principal, status }) => {
    const video = await VideoService.getVideoIfOwner(params.id, principal.orgId);
    if (!video) return status(404, { error: "Video not found" });
    return { video };
  })

  .get(
    "/",
    async function getVideoViewerSettings({ video }) {
      return ViewerAccessService.get(video);
    },
    {
      detail: operation("Videos", "Get a video's viewer settings", {
        description:
          "Who may watch the video (`access`), its watch page and embed switches, the sites that may embed it, the addresses that may play it, and its calls to action. A `null` setting follows the organization's; `effective` shows what applies now.",
      }),
      response: { 200: VideoViewerSettingsResponse, 404: ErrorResponse },
    },
  )

  .patch(
    "/",
    async function updateVideoViewerSettings({ video, body, status }) {
      const result = await ViewerAccessService.update(video, body);
      if (!result.ok) return status(400, { error: result.error });
      return result.settings;
    },
    {
      detail: operation("Videos", "Update a video's viewer settings", {
        description:
          "Send only what changes; `null` returns a setting to the organization's. `password` is stored hashed and never returned. `callsToAction` replaces the whole list. Changes reach viewers within a minute. Owners, admins and API keys can change any video; a member only the videos they uploaded.",
      }),
      beforeHandle: function requireEditor({ video, principal, status }) {
        return canEditVideo(principal, video) ? undefined : status(403, { error: EDIT_VIDEO_FORBIDDEN });
      },
      body: UpdateVideoViewerSettingsBody,
      response: { 200: VideoViewerSettingsResponse, 400: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );

/**
 * `POST /playback/:playbackId/member-token`: a playback token for a signed-in member of a
 * members-only video's organization. Read with the session cookie, so it stays out of the public
 * playback controller, which answers every origin without credentials.
 */
export const memberPlaybackController = new Elysia({
  prefix: "/playback",
  name: "member-playback-controller",
}).post(
  "/:playbackId/member-token",
  async function createMemberPlaybackToken({ params, request, status }) {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return status(401, { error: "Sign in to watch this video" });
    const result = await ViewerAccessService.memberToken(params.playbackId, session.user.id);
    if (!result.ok) return status(result.code, { error: result.error });
    return result.value;
  },
  {
    params: t.Object({ playbackId: t.String({ pattern: "^pb_[A-Za-z0-9]+$" }) }),
    detail: operation("Playback", "Get a playback token as a member", {
      auth: "session",
      description:
        "For a private video whose viewer access is `members`: a playback token, for the organization's default lifetime, when the signed-in user is a member of the video's organization. The watch page asks for it on the viewer's behalf.",
    }),
    response: { 200: ViewerTokenResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
  },
);
