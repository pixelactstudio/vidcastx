import { createContext } from "react";

import type { SavePartState, SaveSummary } from "#app/features/settings/utils/save-form";

export interface SaveRegistry {
  /** `null` takes the part off the bar. */
  register: (id: string, part: SavePartState | null) => void;
  summary: SaveSummary;
  /** The last save left something unsaved. */
  failed: boolean;
  saveAll: () => void;
  discardAll: () => void;
}

export const SaveRegistryContext = createContext<SaveRegistry | null>(null);
