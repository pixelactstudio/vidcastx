import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { PlaylistVisibility } from "#app/features/playlists/validator/playlist-schema";
import { PLAYLIST_VISIBILITIES, PLAYLIST_VISIBILITY_LABELS } from "#app/features/playlists/validator/playlist-schema";

/** The visibility choice of the playlist forms. */
export function VisibilityField({
  id,
  value,
  onChange,
  description,
}: {
  id: string;
  value: PlaylistVisibility;
  onChange: (value: PlaylistVisibility) => void;
  description?: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>Visibility</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        onChange={(event) => {
          onChange(event.target.value === "public" ? "public" : "private");
        }}
      >
        {PLAYLIST_VISIBILITIES.map((option) => (
          <NativeSelectOption key={option} value={option}>
            {PLAYLIST_VISIBILITY_LABELS[option]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}
