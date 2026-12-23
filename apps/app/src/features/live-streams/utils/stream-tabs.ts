export const STREAM_TABS = ["sessions", "connect", "settings"] as const;
export type StreamTab = (typeof STREAM_TABS)[number];
