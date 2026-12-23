import type { VideoCallToAction, VideoViewerSettings, VideoViewerSettingsPatch } from "#app/features/videos/types";
import type {
  CallToActionValues,
  Override,
  ViewerAccessValues,
} from "#app/features/videos/validator/viewer-settings-schema";
import { formatDuration } from "#app/lib/format";
import { formatList, parseList } from "#app/lib/list-input";
import { parseStartTime } from "#app/lib/start-time";

function overrideOf(value: boolean | null): Override {
  if (value === null) return "inherit";
  return value ? "on" : "off";
}

function overridePatch(value: Override): boolean | null {
  if (value === "inherit") return null;
  return value === "on";
}

export function viewerAccessValues(
  settings: VideoViewerSettings,
  visibility: "private" | "public" = "private",
): ViewerAccessValues {
  return {
    access: visibility === "public" ? "public" : settings.access,
    password: "",
    watchPage: overrideOf(settings.watchPageEnabled),
    embed: overrideOf(settings.embedEnabled),
    ownDomains: settings.embedDomains !== null,
    embedDomains: formatList(settings.embedDomains),
    ownNetworks: settings.ipAllowList !== null || settings.ipDenyList !== null,
    ipAllowList: formatList(settings.ipAllowList),
    ipDenyList: formatList(settings.ipDenyList),
  };
}

/**
 * The patch for the form: a blank password keeps the one set, and leaving the domains or networks
 * to the organization sends `null`. Its own lists may be empty: any site, or every network.
 */
export function viewerAccessPatch(values: ViewerAccessValues): VideoViewerSettingsPatch {
  const patch: VideoViewerSettingsPatch = {
    // Public is the video's visibility; how a private one is let in stays as it was.
    ...(values.access === "public" ? {} : { access: values.access }),
    watchPageEnabled: overridePatch(values.watchPage),
    embedEnabled: overridePatch(values.embed),
    embedDomains: values.ownDomains ? parseList(values.embedDomains) : null,
    ipAllowList: values.ownNetworks ? parseList(values.ipAllowList) : null,
    ipDenyList: values.ownNetworks ? parseList(values.ipDenyList) : null,
  };
  if (values.password !== "") patch.password = values.password;
  return patch;
}

export const EMPTY_CALL_TO_ACTION: CallToActionValues = {
  placement: "overlay",
  text: "",
  buttonLabel: "",
  url: "",
  start: "",
  end: "",
};

/** A stored call to action as the form edits it. */
export function callToActionValues(cta: VideoCallToAction): CallToActionValues {
  return {
    placement: cta.placement,
    text: cta.text,
    buttonLabel: cta.buttonLabel,
    url: cta.url,
    start: cta.startSeconds === null ? "" : formatDuration(cta.startSeconds),
    end: cta.endSeconds === null ? "" : formatDuration(cta.endSeconds),
  };
}

type CallToActionInput = NonNullable<VideoViewerSettingsPatch["callsToAction"]>[number];

/** A stored call to action as the API takes it back, so a save keeps its ID. */
export function callToActionInput(cta: VideoCallToAction): CallToActionInput {
  return {
    id: cta.id,
    placement: cta.placement,
    text: cta.text,
    buttonLabel: cta.buttonLabel,
    url: cta.url,
    startSeconds: cta.startSeconds,
    endSeconds: cta.endSeconds,
  };
}

/** A new call to action from the form. An end-screen one has no times. */
export function newCallToAction(values: CallToActionValues): CallToActionInput {
  const overlay = values.placement === "overlay";
  return {
    placement: values.placement,
    text: values.text.trim(),
    buttonLabel: values.buttonLabel.trim(),
    url: values.url.trim(),
    startSeconds: overlay ? (parseStartTime(values.start) ?? 0) : null,
    endSeconds: overlay && values.end !== "" ? (parseStartTime(values.end) ?? null) : null,
  };
}
