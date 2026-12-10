import { createContext } from "react";

/** Starts creating something from anywhere in the app: the top bar, the command palette, the home page. */
export interface CreateActions {
  /** Opens the upload dialog on files from this computer, or on a link the server fetches. */
  upload: (source?: "file" | "url") => void;
  newFolder: () => void;
  newLiveStream: () => void;
  openCommandPalette: () => void;
}

export const CreateActionsContext = createContext<CreateActions | null>(null);
