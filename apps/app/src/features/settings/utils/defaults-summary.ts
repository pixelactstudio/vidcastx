import type { DefaultsSectionId } from "#app/features/settings/constants/defaults-sections";
import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import {
  MAX_RESOLUTION_OPTIONS,
  MP4_SUPPORT_OPTIONS,
  PRESET_OPTIONS,
  RECORDING_VISIBILITY_OPTIONS,
} from "#app/features/settings/constants/media-options";
import { languageLabel } from "#app/features/settings/utils/language-name";
import { mediaValues } from "#app/features/settings/utils/organization-defaults";

export interface SummaryRow {
  label: string;
  value: string;
}

const onOff = (on: boolean) => (on ? "On" : "Off");

function labelOf(options: readonly { value: string; label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function count(amount: number, unit: string): string {
  return `${amount.toLocaleString("en-US")} ${amount === 1 ? unit : `${unit}s`}`;
}

function aiMakes(settings: OrganizationSettings): string {
  const made = [
    settings.aiCaptions ? "Transcript and captions" : null,
    settings.aiChapters ? "chapters" : null,
    settings.aiSummary ? "summary" : null,
  ].filter(Boolean);
  const [first, ...rest] = made;
  if (first === undefined) return "Nothing";
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(", ");
}

function translates(settings: OrganizationSettings): string {
  const tags = settings.captionLanguages ?? settings.instanceDefaults.captionLanguages;
  if (!settings.aiTranslation || tags.length === 0) return "Nothing";
  return tags.map((tag) => languageLabel(tag)).join(", ");
}

function embeds(settings: OrganizationSettings): string {
  if (!settings.embedEnabled) return "Off";
  return settings.embedDomains?.length ? `On, on ${settings.embedDomains.join(", ")}` : "On, on any website";
}

/** Every default as words, for someone who may only read them. The watermark has its own request. */
export function defaultsSummary(
  settings: OrganizationSettings,
  folderName: string,
): Record<Exclude<DefaultsSectionId, "watermark">, SummaryRow[]> {
  const media = mediaValues(settings);
  const { instanceDefaults: server } = settings;
  const trashDays = settings.trashRetentionDays ?? server.trashRetentionDays;
  const sourceDays = settings.sourceRetentionDays ?? server.sourceRetentionDays;
  const tokenSeconds = settings.playbackTokenTtlSeconds ?? server.playbackTokenTtlSeconds;
  return {
    "new-videos": [
      { label: "Visibility", value: settings.defaultVisibility === "public" ? "Public" : "Private" },
      { label: "Folder", value: folderName },
      {
        label: "Review before publishing",
        value: settings.requireReview
          ? "On. Your videos stay private until an owner or admin approves them."
          : "Off",
      },
    ],
    media: [
      { label: "Downloads", value: labelOf(MP4_SUPPORT_OPTIONS, media.defaultMp4Support) },
      { label: "Highest resolution", value: labelOf(MAX_RESOLUTION_OPTIONS, media.maxResolution) },
      { label: "HEVC", value: onOff(media.hevcEnabled) },
      { label: "AV1", value: onOff(media.av1Enabled) },
      { label: "Encryption (AES-128)", value: onOff(media.hlsEncryption) },
      { label: "Quality", value: labelOf(PRESET_OPTIONS, media.encodingPreset) },
    ],
    ai: [
      { label: "AI on new videos", value: onOff(settings.aiEnabled) },
      { label: "Makes", value: settings.aiEnabled ? aiMakes(settings) : "Nothing" },
      { label: "Translates captions into", value: settings.aiEnabled ? translates(settings) : "Nothing" },
    ],
    retention: [
      { label: "Videos in the trash", value: `Kept for ${count(trashDays, "day")}` },
      { label: "Original files", value: sourceDays === 0 ? "Kept forever" : `Kept for ${count(sourceDays, "day")}` },
      { label: "Playback tokens", value: `Last ${count(Math.round(tokenSeconds / 60), "minute")}` },
    ],
    live: [
      {
        label: "Latency",
        value: settings.liveLatency === "low" ? "Low, 2 to 4 seconds" : "Standard, 6 to 10 seconds",
      },
      {
        label: "Viewers can go back",
        value:
          settings.liveDvrWindowSeconds === 0 ? "Off" : count(Math.round(settings.liveDvrWindowSeconds / 60), "minute"),
      },
      { label: "Wait for the encoder", value: count(settings.liveReconnectWindowSeconds, "second") },
      {
        label: "Recording",
        value: settings.liveRecordingEnabled ? "Every session, in the folder of the stream" : "Off",
      },
      {
        label: "Visibility of recordings",
        value: labelOf(RECORDING_VISIBILITY_OPTIONS, settings.liveRecordingVisibility ?? "stream"),
      },
      { label: "Live captions", value: onOff(settings.liveCaptionsEnabled) },
    ],
    branding: [
      { label: "Display name", value: settings.brandName ?? "The product's own" },
      { label: "Accent color", value: settings.brandAccentColor ?? "The product's own" },
      { label: "Player color", value: settings.brandPlayerColor ?? "The accent color" },
      { label: "Logo address", value: settings.brandLogoUrl ?? "None" },
    ],
    "watch-page": [
      { label: "Public watch page", value: onOff(settings.watchPageEnabled) },
      { label: "Embed", value: embeds(settings) },
      { label: "View counts", value: onOff(settings.showViewCount) },
    ],
    restrictions: [
      { label: "Allowed networks", value: settings.ipAllowList?.join(", ") || "Every network" },
      { label: "Blocked networks", value: settings.ipDenyList?.join(", ") || "None" },
    ],
  };
}
