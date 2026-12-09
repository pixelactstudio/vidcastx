import { useState } from "react";

export interface Selection {
  /** Selected ids that are still on screen. */
  ids: string[];
  count: number;
  allSelected: boolean;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  setAll: (selected: boolean) => void;
  clear: () => void;
}

/** Which of `visibleIds` are selected. Ids that leave the screen (trashed, filtered out) drop out of the selection. */
export function useSelection(visibleIds: readonly string[]): Selection {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const ids = visibleIds.filter((id) => selected.has(id));

  return {
    ids,
    count: ids.length,
    allSelected: visibleIds.length > 0 && ids.length === visibleIds.length,
    isSelected: (id) => selected.has(id),
    toggle: (id) => {
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    setAll: (on) => {
      setSelected(on ? new Set(visibleIds) : new Set());
    },
    clear: () => {
      setSelected(new Set());
    },
  };
}
