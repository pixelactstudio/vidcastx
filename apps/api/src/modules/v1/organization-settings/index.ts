import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { invalidateOrganizationViewerSettings } from "@server/modules/v1/viewer-access/settings";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import type { OrganizationSettingsRow } from "./service";
import { ErrorResponse, OrganizationSettingsResponse, UpdateOrganizationSettingsBody } from "./model";
import { OrganizationSettingsService, orgInstanceDefaults } from "./service";

const errors = { 401: ErrorResponse, 403: ErrorResponse };

/** The stored settings as the API returns them: an allowlist, plus the instance's defaults. */
function presentSettings(row: OrganizationSettingsRow, defaults: Awaited<ReturnType<typeof orgInstanceDefaults>>) {
  return {
    defaultVisibility: row.defaultVisibility,
    defaultFolderId: row.defaultFolderId,
    aiEnabled: row.aiEnabled,
    aiCaptions: row.aiCaptions,
    aiChapters: row.aiChapters,
    aiSummary: row.aiSummary,
    aiTranslation: row.aiTranslation,
    captionLanguages: row.captionLanguages,
    trashRetentionDays: row.trashRetentionDays,
    sourceRetentionDays: row.sourceRetentionDays,
    playbackTokenTtlSeconds: row.playbackTokenTtlSeconds,
    defaultMp4Support: row.defaultMp4Support,
    maxResolution: row.maxResolution,
    encodingPreset: row.encodingPreset,
    hevcEnabled: row.hevcEnabled,
    av1Enabled: row.av1Enabled,
    hlsEncryption: row.hlsEncryption,
    liveLatency: row.liveLatency,
    liveDvrWindowSeconds: row.liveDvrWindowSeconds,
    liveRecordingEnabled: row.liveRecordingEnabled,
    liveReconnectWindowSeconds: row.liveReconnectWindowSeconds,
    liveRecordingVisibility: row.liveRecordingVisibility,
    liveCaptionsEnabled: row.liveCaptionsEnabled,
    requireReview: row.requireReview,
    requireTwoFactor: row.requireTwoFactor,
    watchPageEnabled: row.watchPageEnabled,
    embedEnabled: row.embedEnabled,
    showViewCount: row.showViewCount,
    embedDomains: row.embedDomains,
    ipAllowList: row.ipAllowList,
    ipDenyList: row.ipDenyList,
    brandName: row.brandName,
    brandAccentColor: row.brandAccentColor,
    brandLogoUrl: row.brandLogoUrl,
    brandPlayerColor: row.brandPlayerColor,
    updatedAt: row.updatedAt,
    instanceDefaults: defaults,
  };
}

/**
 * The organization's settings: defaults for new videos and live streams,
 * AI, trash retention, playback tokens and branding. Every member reads
 * them; owners and admins (and API keys) change them.
 */
export const organizationSettingsController = new Elysia({
  prefix: "/organization/settings",
  name: "organization-settings-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/",
    async function getOrganizationSettings({ principal }) {
      const row = await OrganizationSettingsService.get(principal.orgId);
      return presentSettings(row, await orgInstanceDefaults(principal.orgId));
    },
    {
      detail: operation("Organization", "Get the organization's settings", {
        description:
          "Defaults for new videos and live streams, AI, trash retention, playback tokens, the watch page and embed, playback restrictions and branding. A `null` setting uses the server's default, listed in `instanceDefaults`. Any member can read them.",
      }),
      response: { 200: OrganizationSettingsResponse, ...errors },
    },
  )

  .patch(
    "/",
    async function updateOrganizationSettings({ body, principal, request, status }) {
      const result = await OrganizationSettingsService.update(principal.orgId, body, principal);
      if (!result.ok) return status(400, { error: result.error });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "organization.settings_changed",
        targetType: "organization",
        targetId: principal.orgId,
        details: { changed: Object.keys(body).toSorted().join(",") },
      });
      // Watch pages, embeds and playback read the pages, restrictions and branding through a cache.
      await invalidateOrganizationViewerSettings(principal.orgId);
      return presentSettings(result.settings, await orgInstanceDefaults(principal.orgId));
    },
    {
      requireManager: true,
      detail: operation("Organization", "Update the organization's settings", {
        description:
          "Send only what changes; `null` returns a setting to the server's default. Defaults apply to videos and live streams created from now on, retention to the next trash purge; pages, playback restrictions and branding reach viewers within a minute. Needs an owner or admin role (API keys qualify).",
      }),
      body: UpdateOrganizationSettingsBody,
      response: { 200: OrganizationSettingsResponse, 400: ErrorResponse, ...errors },
    },
  );
