/** The sections of the Defaults page: their anchor, their heading, and their name on the save bar. */
export const DEFAULTS_SECTIONS = [
  { id: "new-videos", label: "New videos and streams", part: "New videos" },
  { id: "media", label: "Media", part: "Media" },
  { id: "ai", label: "AI", part: "AI" },
  { id: "retention", label: "Retention and tokens", part: "Retention" },
  { id: "live", label: "Live streams", part: "Live streams" },
  { id: "branding", label: "Branding", part: "Branding" },
  { id: "watch-page", label: "Watch page and embeds", part: "Watch page" },
  { id: "restrictions", label: "Playback restrictions", part: "Playback restrictions" },
  { id: "watermark", label: "Watermark", part: "Watermark" },
] as const;

export type DefaultsSectionId = (typeof DEFAULTS_SECTIONS)[number]["id"];

export function defaultsSection(id: DefaultsSectionId) {
  return DEFAULTS_SECTIONS.find((section) => section.id === id) ?? DEFAULTS_SECTIONS[0];
}
