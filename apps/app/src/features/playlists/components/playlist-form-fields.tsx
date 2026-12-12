import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { PlaylistVisibility } from "#app/features/playlists/validator/playlist-schema";
import {
  isPlaylistVisibility,
  PLAYLIST_VISIBILITIES,
  PLAYLIST_VISIBILITY_LABELS,
} from "#app/features/playlists/validator/playlist-schema";

/** The visibility select of the playlist forms. */
export function VisibilitySelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: PlaylistVisibility;
  onChange: (value: PlaylistVisibility) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>Visibility</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        onChange={(event) => {
          if (isPlaylistVisibility(event.target.value)) onChange(event.target.value);
        }}
      >
        {PLAYLIST_VISIBILITIES.map((option) => (
          <NativeSelectOption key={option} value={option}>
            {PLAYLIST_VISIBILITY_LABELS[option]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldDescription>A public playlist shows only its public, ready videos.</FieldDescription>
    </Field>
  );
}
