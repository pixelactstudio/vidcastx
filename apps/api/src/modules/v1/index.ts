import { Elysia } from "elysia";

import { accessibilityController } from "./accessibility";
import { aiController } from "./ai";
import { apiKeyController } from "./api-keys";
import { folderController } from "./folders";
import { liveStreamController } from "./live-streams";
import { organizationSettingsController } from "./organization-settings";
import { playbackController } from "./playback";
import { playlistController, publicPlaylistController } from "./playlists";
import { reportController } from "./reports";
import { searchController } from "./search";
import { signingKeyController } from "./signing-keys";
import { systemController } from "./system";
import { directUploadController, uploadController } from "./uploads";
import { videoController } from "./videos";
import { memberPlaybackController, videoViewerSettingsController } from "./viewer-access";
import { webhookController } from "./webhooks";
import { whipController } from "./whip";

/**
 * V1 Router: Groups all v1 routes under /v1 prefix.
 * Auth and org validation are handled per-controller,
 * since not all routes require an active organization.
 */
const v1Router = new Elysia({
  prefix: "/v1",
  name: "v1-router",
})
  .use(videoController)
  .use(uploadController)
  .use(directUploadController)
  .use(folderController)
  .use(playbackController)
  .use(publicPlaylistController)
  .use(playlistController)
  .use(memberPlaybackController)
  .use(videoViewerSettingsController)
  .use(searchController)
  .use(aiController)
  .use(liveStreamController)
  .use(apiKeyController)
  .use(signingKeyController)
  .use(webhookController)
  .use(organizationSettingsController)
  .use(accessibilityController)
  .use(reportController)
  .use(whipController)
  .use(systemController);

export default v1Router;
