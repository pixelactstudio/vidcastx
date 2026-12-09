import type { LucideIcon } from "lucide-react";
import { FolderPlus, Link2, Radio, Upload } from "lucide-react";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";

export interface CreateItem {
  label: string;
  description: string;
  icon: LucideIcon;
  run: (actions: CreateActions) => void;
}

/** Everything the "New" menu and the command palette can start. */
export const CREATE_ITEMS: CreateItem[] = [
  {
    label: "Upload video",
    description: "Files from this computer, in resumable parts",
    icon: Upload,
    run: (actions) => {
      actions.upload("file");
    },
  },
  {
    label: "Import from URL",
    description: "The server fetches a public link",
    icon: Link2,
    run: (actions) => {
      actions.upload("url");
    },
  },
  {
    label: "New folder",
    description: "Group videos in the library",
    icon: FolderPlus,
    run: (actions) => {
      actions.newFolder();
    },
  },
  {
    label: "New live stream",
    description: "A lasting place to stream to",
    icon: Radio,
    run: (actions) => {
      actions.newLiveStream();
    },
  },
];
