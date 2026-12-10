import type { Treaty } from "@elysiajs/eden";

import type {
  AiDefaultsValues,
  BrandingValues,
  LiveDefaultsValues,
  MediaDefaultsValues,
  RetentionDefaultsValues,
  VideoDefaultsValues,
} from "#app/features/settings/validator/organization-defaults-schema";
import type { api } from "#app/lib/api";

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
  return { defaultVisibility: settings.defaultVisibility, defaultFolderId: settings.defaultFolderId };
}

export function videoPatch(values: VideoDefaultsValues): OrganizationSettingsPatch {
  return { defaultVisibility: values.defaultVisibility, defaultFolderId: values.defaultFolderId };
}

const MAX_RESOLUTIONS = ["720", "1080", "1440", "2160"] as const;

function maxResolutionValue(height: number | null): MediaDefaultsValues["maxResolution"] {
  return MAX_RESOLUTIONS.find((value) => Number(value) === height) ?? "";
}

function maxResolutionPatch(value: MediaDefaultsValues["maxResolution"]): OrganizationSettingsPatch["maxResolution"] {
  switch (value) {
    case "720":
      return 720;
    case "1080":
      return 1080;
    case "1440":
      return 1440;
    case "2160":
      return 2160;
    default:
      return null;
  }
}

export function mediaValues(settings: OrganizationSettings): MediaDefaultsValues {
  return {
    defaultMp4Support: settings.defaultMp4Support ?? "none",
    maxResolution: maxResolutionValue(settings.maxResolution),
    hevcEnabled: settings.hevcEnabled,
    av1Enabled: settings.av1Enabled,
    hlsEncryption: settings.hlsEncryption,
  };
}

export function mediaPatch(values: MediaDefaultsValues): OrganizationSettingsPatch {
  return {
    defaultMp4Support: values.defaultMp4Support === "none" ? null : values.defaultMp4Support,
    maxResolution: maxResolutionPatch(values.maxResolution),
    hevcEnabled: values.hevcEnabled,
    av1Enabled: values.av1Enabled,
    hlsEncryption: values.hlsEncryption,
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
    sourceRetentionDays: numberOrBlank(settings.sourceRetentionDays),
    playbackTokenTtlMinutes:
      settings.playbackTokenTtlSeconds === null ? "" : String(Math.round(settings.playbackTokenTtlSeconds / 60)),
  };
}

export function retentionPatch(values: RetentionDefaultsValues): OrganizationSettingsPatch {
  const days = blankToNull(values.trashRetentionDays);
  const sourceDays = blankToNull(values.sourceRetentionDays);
  const minutes = blankToNull(values.playbackTokenTtlMinutes);
  return {
    trashRetentionDays: days === null ? null : Number(days),
    sourceRetentionDays: sourceDays === null ? null : Number(sourceDays),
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
    brandLogoUrl: settings.brandLogoUrl ?? "",
  };
}

export function brandingPatch(values: BrandingValues): OrganizationSettingsPatch {
  return {
    brandName: blankToNull(values.brandName),
    brandAccentColor: blankToNull(values.brandAccentColor),
    brandLogoUrl: blankToNull(values.brandLogoUrl),
  };
}
