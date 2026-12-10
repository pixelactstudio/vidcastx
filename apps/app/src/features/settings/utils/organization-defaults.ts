import type { Treaty } from "@elysiajs/eden";

import type {
  AiDefaultsValues,
  BrandingValues,
  LiveDefaultsValues,
  PlaybackRestrictionsValues,
  RetentionDefaultsValues,
  VideoDefaultsValues,
  ViewerPagesValues,
} from "#app/features/settings/validator/organization-defaults-schema";
import type { api } from "#app/lib/api";
import { formatList, parseList } from "#app/lib/list-input";

type SettingsApi = (typeof api.api.v1)["organization"]["settings"];

/** The organization's settings as the API returns them. */
export type OrganizationSettings = Treaty.Data<SettingsApi["get"]>;
/** What `PATCH /v1/organization/settings` takes. */
export type OrganizationSettingsPatch = NonNullable<Parameters<SettingsApi["patch"]>[0]>;

const blankToNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());
const numberOrBlank = (value: number | null): string => (value === null ? "" : String(value));

/** Distinct, trimmed tags of a comma-separated list. */
export function parseLanguages(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

export function videoValues(settings: OrganizationSettings): VideoDefaultsValues {
  return {
    defaultVisibility: settings.defaultVisibility,
    defaultFolderId: settings.defaultFolderId,
    requireReview: settings.requireReview,
  };
}

export function videoPatch(values: VideoDefaultsValues): OrganizationSettingsPatch {
  return {
    defaultVisibility: values.defaultVisibility,
    defaultFolderId: values.defaultFolderId,
    requireReview: values.requireReview,
  };
}

export function aiValues(settings: OrganizationSettings): AiDefaultsValues {
  return {
    aiEnabled: settings.aiEnabled,
    aiCaptions: settings.aiCaptions,
    aiChapters: settings.aiChapters,
    aiSummary: settings.aiSummary,
    aiTranslation: settings.aiTranslation,
    ownLanguages: settings.captionLanguages !== null,
    captionLanguages: (settings.captionLanguages ?? settings.instanceDefaults.captionLanguages).join(", "),
  };
}

export function aiPatch(values: AiDefaultsValues): OrganizationSettingsPatch {
  return {
    aiEnabled: values.aiEnabled,
    aiCaptions: values.aiCaptions,
    aiChapters: values.aiChapters,
    aiSummary: values.aiSummary,
    aiTranslation: values.aiTranslation,
    captionLanguages: values.ownLanguages ? parseLanguages(values.captionLanguages) : null,
  };
}

export function retentionValues(settings: OrganizationSettings): RetentionDefaultsValues {
  return {
    trashRetentionDays: numberOrBlank(settings.trashRetentionDays),
    playbackTokenTtlMinutes:
      settings.playbackTokenTtlSeconds === null ? "" : String(Math.round(settings.playbackTokenTtlSeconds / 60)),
  };
}

export function retentionPatch(values: RetentionDefaultsValues): OrganizationSettingsPatch {
  const days = blankToNull(values.trashRetentionDays);
  const minutes = blankToNull(values.playbackTokenTtlMinutes);
  return {
    trashRetentionDays: days === null ? null : Number(days),
    playbackTokenTtlSeconds: minutes === null ? null : Number(minutes) * 60,
  };
}

export function liveValues(settings: OrganizationSettings): LiveDefaultsValues {
  return {
    liveLatency: settings.liveLatency,
    liveDvrWindowMinutes: Math.round(settings.liveDvrWindowSeconds / 60),
    liveRecordingEnabled: settings.liveRecordingEnabled,
    liveReconnectWindowSeconds: settings.liveReconnectWindowSeconds,
    liveRecordingVisibility: settings.liveRecordingVisibility ?? "stream",
  };
}

export function livePatch(values: LiveDefaultsValues): OrganizationSettingsPatch {
  return {
    liveLatency: values.liveLatency,
    liveDvrWindowSeconds: values.liveDvrWindowMinutes * 60,
    liveRecordingEnabled: values.liveRecordingEnabled,
    liveReconnectWindowSeconds: values.liveReconnectWindowSeconds,
    liveRecordingVisibility: values.liveRecordingVisibility === "stream" ? null : values.liveRecordingVisibility,
  };
}

export function brandingValues(settings: OrganizationSettings): BrandingValues {
  return {
    brandName: settings.brandName ?? "",
    brandAccentColor: settings.brandAccentColor ?? "",
    brandPlayerColor: settings.brandPlayerColor ?? "",
    brandLogoUrl: settings.brandLogoUrl ?? "",
  };
}

export function brandingPatch(values: BrandingValues): OrganizationSettingsPatch {
  return {
    brandName: blankToNull(values.brandName),
    brandAccentColor: blankToNull(values.brandAccentColor),
    brandPlayerColor: blankToNull(values.brandPlayerColor),
    brandLogoUrl: blankToNull(values.brandLogoUrl),
  };
}

/** An empty list is stored as `null`: no restriction. */
function listOrNull(value: string): string[] | null {
  const entries = parseList(value);
  return entries.length === 0 ? null : entries;
}

export function viewerPagesValues(settings: OrganizationSettings): ViewerPagesValues {
  return {
    watchPageEnabled: settings.watchPageEnabled,
    embedEnabled: settings.embedEnabled,
    embedDomains: formatList(settings.embedDomains),
  };
}

export function viewerPagesPatch(values: ViewerPagesValues): OrganizationSettingsPatch {
  return {
    watchPageEnabled: values.watchPageEnabled,
    embedEnabled: values.embedEnabled,
    embedDomains: listOrNull(values.embedDomains),
  };
}

export function restrictionsValues(settings: OrganizationSettings): PlaybackRestrictionsValues {
  return { ipAllowList: formatList(settings.ipAllowList), ipDenyList: formatList(settings.ipDenyList) };
}

export function restrictionsPatch(values: PlaybackRestrictionsValues): OrganizationSettingsPatch {
  return { ipAllowList: listOrNull(values.ipAllowList), ipDenyList: listOrNull(values.ipDenyList) };
}
