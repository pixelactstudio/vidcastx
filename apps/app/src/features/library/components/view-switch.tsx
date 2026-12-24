import { Grid01, List } from "@untitledui/icons";

import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LibraryView } from "#app/features/library/utils/library-view";

const VIEW_OPTIONS = [
  { value: "grid", label: <Grid01 />, ariaLabel: "Grid view" },
  { value: "list", label: <List />, ariaLabel: "List view" },
] as const;

export function ViewSwitch({ view, onViewChange }: { view: LibraryView; onViewChange: (view: LibraryView) => void }) {
  return (
    <SegmentedControl size="view" aria-label="View" value={view} onValueChange={onViewChange} options={VIEW_OPTIONS} />
  );
}
