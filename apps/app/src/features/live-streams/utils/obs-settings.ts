/** Keyframe interval every encoder should use: the live worker cuts 2-second segments. */
export const KEYFRAME_INTERVAL_SECONDS = 2;

/** Recommended video bitrates (CBR), from the "Going live" guide. */
export const RECOMMENDED_BITRATES = [
  { label: "1080p30", kbps: 6000 },
  { label: "720p60", kbps: 4500 },
  { label: "720p30", kbps: 3000 },
] as const;

/** What OBS's Stream Key field gets when the key itself cannot be shown (it was shown once). */
export const HIDDEN_KEY_PLACEHOLDER = "<the stream key you saved>";

export interface ObsSettingsInput {
  /** OBS's Server: the stream's RTMP (or RTMPS) ingest URL. */
  server: string;
  /** OBS's Stream Key (`<id>?pass=<key>`); null when it is not on screen any more. */
  obsStreamKey: string | null;
}

/** One row of the OBS settings: the label OBS uses and the value to enter. */
export interface ObsSetting {
  label: string;
  value: string;
}

export function obsSettings({ server, obsStreamKey }: ObsSettingsInput): ObsSetting[] {
  return [
    { label: "Service", value: "Custom..." },
    { label: "Server", value: server },
    { label: "Stream Key", value: obsStreamKey ?? HIDDEN_KEY_PLACEHOLDER },
    { label: "Video encoder", value: "x264, or your GPU's H.264 encoder" },
    { label: "Rate control", value: "CBR" },
    {
      label: "Bitrate",
      value: RECOMMENDED_BITRATES.map((rate) => `${String(rate.kbps)} kbps for ${rate.label}`).join(", "),
    },
    { label: "Keyframe interval", value: `${String(KEYFRAME_INTERVAL_SECONDS)} s` },
    { label: "Audio", value: "AAC, 160 kbps, 48 kHz" },
  ];
}

/** The settings as text to paste into notes or a runbook: `Label: value` per line. */
export function obsSettingsText(input: ObsSettingsInput): string {
  return obsSettings(input)
    .map((setting) => `${setting.label}: ${setting.value}`)
    .join("\n");
}
