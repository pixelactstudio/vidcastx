import type { PlaylistVisibility } from "#app/features/playlists/validator/playlist-schema";
import { RadioCards } from "#app/components/radio-cards";
import { PLAYLIST_VISIBILITIES, PLAYLIST_VISIBILITY_LABELS } from "#app/features/playlists/validator/playlist-schema";

const OPTIONS = PLAYLIST_VISIBILITIES.map((value) => ({
  value,
  label: PLAYLIST_VISIBILITY_LABELS[value],
  hint: value === "public" ? "Gets its own page and embed. Shows only its public, ready videos." : undefined,
}));

/** The visibility choice of the playlist forms. */
export function VisibilityField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: PlaylistVisibility;
  onChange: (value: PlaylistVisibility) => void;
}) {
  return <RadioCards id={id} label="Visibility" value={value} options={OPTIONS} onChange={onChange} />;
}
