import { z } from "zod";

export const PLAYLIST_VISIBILITIES = ["private", "public"] as const;
export type PlaylistVisibility = (typeof PLAYLIST_VISIBILITIES)[number];

export const PLAYLIST_VISIBILITY_LABELS = {
  private: "Private: only the team",
  public: "Public: anyone with the link",
} as const satisfies Record<PlaylistVisibility, string>;

export const PlaylistSchema = z.object({
  title: z.string().trim().min(1, "Give the playlist a title").max(200, "Keep the title under 200 characters"),
  description: z.string().max(5000, "Keep the description under 5,000 characters"),
  visibility: z.enum(PLAYLIST_VISIBILITIES),
});

export type PlaylistValues = z.infer<typeof PlaylistSchema>;

/** What the API takes: an empty description is no description. */
export interface PlaylistBody {
  title: string;
  description: string | null;
  visibility: PlaylistVisibility;
}

export function playlistBody(values: PlaylistValues): PlaylistBody {
  const description = values.description.trim();
  return {
    title: values.title.trim(),
    description: description === "" ? null : description,
    visibility: values.visibility,
  };
}

export function isPlaylistVisibility(value: string): value is PlaylistVisibility {
  return (PLAYLIST_VISIBILITIES as readonly string[]).includes(value);
}
