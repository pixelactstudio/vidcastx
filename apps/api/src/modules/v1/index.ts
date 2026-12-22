import { Elysia } from "elysia";

import { accessibilityController } from "./accessibility";
import { adminController } from "./admin";
import { aiController } from "./ai";
import { analyticsAnnotationsController, organizationAnalyticsController } from "./analytics";
import { apiKeyController } from "./api-keys";
import { auditEventController } from "./audit-events";
import { accountExportController, organizationExportController } from "./exports";
import { folderAccessController } from "./folder-access";
import { folderController } from "./folders";
import { homeController } from "./home";
import { liveStreamController } from "./live-streams";
import { ltiPlatformController } from "./lti";
import { meController } from "./me";
import { memberSecurityController } from "./member-security";
import { memberController } from "./members";
import { notificationPreferencesController } from "./notification-preferences";
import { organizationDomainController } from "./organization-domains";
import { adminOrganizationLimitsController, organizationLimitsController } from "./organization-limits";
import { organizationSettingsController } from "./organization-settings";
import { playbackController } from "./playback";
import { playlistController, publicPlaylistController } from "./playlists";
import { avatarController, profilePhotoController } from "./profile-photo";
import { reportController } from "./reports";
import { retentionController } from "./retention";
import { searchController } from "./search";
import { signingKeyController } from "./signing-keys";
import { subOrganizationController } from "./sub-organizations";
import { systemController } from "./system";
import { directUploadController, uploadController } from "./uploads";
import { adminOrganizationUsageController, organizationUsageController } from "./usage";
import { videoController } from "./videos";
import { memberPlaybackController, videoViewerSettingsController } from "./viewer-access";
import { watermarkController } from "./watermark";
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
  .use(homeController)
  .use(memberPlaybackController)
  .use(videoViewerSettingsController)
  .use(searchController)
  .use(aiController)
  .use(liveStreamController)
  .use(apiKeyController)
  .use(auditEventController)
  .use(signingKeyController)
  .use(webhookController)
  .use(organizationSettingsController)
  .use(organizationLimitsController)
  .use(adminOrganizationLimitsController)
  .use(accessibilityController)
  .use(reportController)
  .use(organizationDomainController)
  .use(subOrganizationController)
  .use(folderAccessController)
  .use(memberSecurityController)
  .use(memberController)
  .use(meController)
  .use(profilePhotoController)
  .use(avatarController)
  .use(adminController)
  .use(whipController)
  .use(systemController)
  .use(notificationPreferencesController)
  .use(organizationExportController)
  .use(accountExportController)
  .use(retentionController)
  .use(watermarkController)
  .use(organizationAnalyticsController)
  .use(analyticsAnnotationsController)
  .use(organizationUsageController)
  .use(adminOrganizationUsageController)
  .use(ltiPlatformController);

export default v1Router;
