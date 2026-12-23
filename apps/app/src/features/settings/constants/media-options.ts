export const MP4_SUPPORT_OPTIONS = [
  { value: "none", label: "None" },
  { value: "capped-1080p", label: "MP4 up to 1080p, and M4A audio" },
  { value: "video-only", label: "MP4 up to 1080p" },
  { value: "audio-only", label: "M4A audio only" },
] as const;

export const MAX_RESOLUTION_OPTIONS = [
  { value: "", label: "This server's default" },
  { value: "720", label: "720p" },
  { value: "1080", label: "1080p" },
  { value: "1440", label: "1440p" },
  { value: "2160", label: "2160p (4K)" },
] as const;

export const PRESET_OPTIONS = [
  { value: "economy", label: "Economy" },
  { value: "standard", label: "Standard" },
  { value: "high", label: "High" },
] as const;

export const RECORDING_VISIBILITY_OPTIONS = [
  { value: "stream", label: "Same as the stream" },
  { value: "private", label: "Private (signed playback)" },
  { value: "public", label: "Public (public playback)" },
] as const;
