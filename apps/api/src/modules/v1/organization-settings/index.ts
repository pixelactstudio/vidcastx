import { accessControl } from "@server/auth";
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
    hevcEnabled: row.hevcEnabled,
    av1Enabled: row.av1Enabled,
    hlsEncryption: row.hlsEncryption,
    liveLatency: row.liveLatency,
    liveDvrWindowSeconds: row.liveDvrWindowSeconds,
    liveRecordingEnabled: row.liveRecordingEnabled,
    liveReconnectWindowSeconds: row.liveReconnectWindowSeconds,
    liveRecordingVisibility: row.liveRecordingVisibility,
    brandName: row.brandName,
    brandAccentColor: row.brandAccentColor,
    brandLogoUrl: row.brandLogoUrl,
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
          "Defaults for new videos and live streams, AI, trash retention, playback tokens and branding. A `null` setting uses the server's default, listed in `instanceDefaults`. Any member can read them.",
      }),
      response: { 200: OrganizationSettingsResponse, ...errors },
    },
  )

  .patch(
    "/",
    async function updateOrganizationSettings({ body, principal, status }) {
      const result = await OrganizationSettingsService.update(principal.orgId, body);
      if (!result.ok) return status(400, { error: result.error });
      return presentSettings(result.settings, await orgInstanceDefaults(principal.orgId));
    },
    {
      requireManager: true,
      detail: operation("Organization", "Update the organization's settings", {
        description:
          "Send only what changes; `null` returns a setting to the server's default. Applies to videos and live streams created from now on, and to the next trash purge. Needs an owner or admin role (API keys qualify).",
      }),
      body: UpdateOrganizationSettingsBody,
      response: { 200: OrganizationSettingsResponse, 400: ErrorResponse, ...errors },
    },
  );
