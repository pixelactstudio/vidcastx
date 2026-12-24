import { audioMenuLabels } from "./audio-tracks";

/** The speeds the settings offer; the one playing is added when it is not among them. */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/** A text, audio and picture track as the player store lists them. */
export interface TextTrackState {
  id: string;
  kind: string;
  label: string;
  language: string;
  mode: string;
}

export interface AudioTrackState {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
}

export interface RenditionState {
  id: string;
  width?: number | undefined;
  height?: number | undefined;
  bitrate?: number | undefined;
  selected: boolean;
}

/** What the settings are built from. A list or rate the media does not have leaves its section out. */
export interface SettingsState {
  textTracks: readonly TextTrackState[];
  audioTracks: readonly AudioTrackState[];
  renditions: readonly RenditionState[];
  /** The rendition playing now; null when unknown. */
  activeRendition: RenditionState | null;
  /** Null when the speed cannot change (live streams). */
  playbackRate: number | null;
}

export type SettingKey = "captions" | "audio" | "quality" | "speed";

export interface SettingOption {
  value: string;
  label: string;
  /** A small note at the right, such as `HD`. */
  hint?: string;
  checked: boolean;
}

export interface Setting {
  key: SettingKey;
  label: string;
  /** The current choice, as the settings' first page shows it. */
  value: string;
  options: SettingOption[];
}

export const AUTO = "auto";
export const OFF = "off";

function choice(key: SettingKey, label: string, options: SettingOption[]): Setting {
  return { key, label, value: options.find((option) => option.checked)?.label ?? "", options };
}

/** The caption and subtitle tracks among the text tracks (chapters and thumbnails are tracks too). */
export function captionTracks(tracks: readonly TextTrackState[]): TextTrackState[] {
  return tracks.filter((track) => track.kind === "subtitles" || track.kind === "captions");
}

function captionsSetting(tracks: readonly TextTrackState[]): Setting | null {
  const captions = captionTracks(tracks);
  if (captions.length === 0) return null;
  const names = captions.map((track) => track.label || track.language || "Captions");
  const options = captions.map((track, index) => {
    const name = names[index] ?? "";
    const shared = names.filter((other) => other === name).length > 1;
    const label = shared && track.kind === "captions" ? `${name} (CC)` : name;
    return { value: track.id, label, checked: track.mode === "showing" };
  });
  const off = { value: OFF, label: "Off", checked: options.every((option) => !option.checked) };
  return choice("captions", "Captions", [off, ...options]);
}

function audioSetting(tracks: readonly AudioTrackState[]): Setting | null {
  const labels = audioMenuLabels(tracks.map((track) => ({ name: track.label, lang: track.language })));
  if (labels.length === 0) return null;
  const options = tracks.map((track, index) => ({
    value: track.id,
    label: labels[index] ?? "",
    checked: track.enabled,
  }));
  return choice("audio", "Audio", options);
}

/** A rendition's size as viewers know it: the shorter side of the picture. */
function size(rendition: RenditionState): number {
  const { width, height } = rendition;
  if (width && height) return Math.min(width, height);
  return height ?? width ?? 0;
}

function renditionLabel(rendition: RenditionState): string {
  if (size(rendition) > 0) return `${String(size(rendition))}p`;
  return rendition.bitrate ? `${String(Math.round(rendition.bitrate / 1000))} kbps` : "Video";
}

function tier(height: number): string | null {
  if (height >= 4320) return "8K";
  if (height >= 2160) return "4K";
  return height >= 1080 && height < 1440 ? "HD" : null;
}

/** The note beside a size: its name, or its bitrate when another rendition has the same size. */
function renditionHint(rendition: RenditionState, all: readonly RenditionState[]): string | null {
  const shared = all.some((other) => other !== rendition && size(other) === size(rendition));
  if (shared && rendition.bitrate) return `${(rendition.bitrate / 1_000_000).toFixed(1)} Mbps`;
  return tier(size(rendition));
}

function qualitySetting(renditions: readonly RenditionState[], active: RenditionState | null): Setting | null {
  if (renditions.length < 2) return null;
  const sorted = renditions.toSorted((a, b) => size(b) - size(a) || (b.bitrate ?? 0) - (a.bitrate ?? 0));
  const picked = renditions.find((rendition) => rendition.selected);
  const playing = picked === undefined && active ? renditionLabel(active) : null;
  const auto: SettingOption = { value: AUTO, label: "Auto", checked: picked === undefined };
  if (playing) auto.hint = playing;
  const options = sorted.map((rendition) => {
    const option: SettingOption = {
      value: rendition.id,
      label: renditionLabel(rendition),
      checked: rendition === picked,
    };
    const hint = renditionHint(rendition, renditions);
    if (hint) option.hint = hint;
    return option;
  });
  const setting = choice("quality", "Quality", [auto, ...options]);
  if (playing) setting.value = `Auto (${playing})`;
  return setting;
}

export function speedLabel(rate: number): string {
  return rate === 1 ? "Normal" : `${String(rate)}×`;
}

function speedSetting(rate: number | null): Setting | null {
  if (rate === null) return null;
  const rates = SPEEDS.some((speed) => speed === rate) ? [...SPEEDS] : [...SPEEDS, rate].toSorted((a, b) => a - b);
  const options = rates.map((speed) => ({ value: String(speed), label: speedLabel(speed), checked: speed === rate }));
  return choice("speed", "Speed", options);
}

/** The settings menu's sections for what is playing, in the order the menu shows them. */
export function settingsFor(state: SettingsState): Setting[] {
  return [
    captionsSetting(state.textTracks),
    audioSetting(state.audioTracks),
    qualitySetting(state.renditions, state.activeRendition),
    speedSetting(state.playbackRate),
  ].filter((setting) => setting !== null);
}
