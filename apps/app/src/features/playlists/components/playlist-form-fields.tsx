import { Label } from "@vidcastx/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";

import type { PlaylistVisibility } from "#app/features/playlists/validator/playlist-schema";
import { PLAYLIST_VISIBILITIES, PLAYLIST_VISIBILITY_LABELS } from "#app/features/playlists/validator/playlist-schema";

const HINTS = {
  private: null,
  public: "Gets its own page and embed. Shows only its public, ready videos.",
} as const satisfies Record<PlaylistVisibility, string | null>;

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
  return (
    <div className="flex flex-col gap-1.5">
      <Label id={`${id}-label`}>Visibility</Label>
      <RadioGroup
        aria-labelledby={`${id}-label`}
        value={value}
        onValueChange={(next) => {
          const chosen = PLAYLIST_VISIBILITIES.find((option) => option === next);
          if (chosen) onChange(chosen);
        }}
      >
        {PLAYLIST_VISIBILITIES.map((option) => (
          <Label
            key={option}
            className="has-data-checked:border-primary has-data-checked:bg-brand-subtle flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors"
          >
            <RadioGroupItem value={option} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{PLAYLIST_VISIBILITY_LABELS[option]}</span>
              {HINTS[option] ? (
                <span className="text-muted-foreground text-sm font-normal">{HINTS[option]}</span>
              ) : null}
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}
