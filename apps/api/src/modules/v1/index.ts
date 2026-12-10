import { Elysia } from "elysia";

import { aiController } from "./ai";
import { apiKeyController } from "./api-keys";
import { accountExportController, organizationExportController } from "./exports";
import { folderController } from "./folders";
import { liveStreamController } from "./live-streams";
import { notificationPreferencesController } from "./notification-preferences";
import { organizationSettingsController } from "./organization-settings";
import { playbackController } from "./playback";
import { retentionController } from "./retention";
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
  .use(memberPlaybackController)
  .use(videoViewerSettingsController)
  .use(searchController)
  .use(aiController)
  .use(liveStreamController)
  .use(apiKeyController)
  .use(signingKeyController)
  .use(webhookController)
  .use(organizationSettingsController)
  .use(whipController)
  .use(systemController)
  .use(notificationPreferencesController)
  .use(organizationExportController)
  .use(accountExportController)
  .use(retentionController);

export default v1Router;
