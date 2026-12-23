import type { ComponentType, SVGProps } from "react";
import { FolderPlus, Link01, Signal01, Upload01 } from "@untitledui/icons";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";

export interface CreateItem {
  label: string;
  description: string;
  /** Where the palette words it shorter. */
  paletteDescription?: string;
  /** Where the New menu's sheet on a phone words it differently. */
  phoneDescription?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  run: (actions: CreateActions) => void;
}

/** Everything the "New" menu and the command palette can start. */
export const CREATE_ITEMS: CreateItem[] = [
  {
    label: "Upload video",
    description: "One or many files from this computer",
    paletteDescription: "Files from this computer",
    phoneDescription: "Files from this phone",
    icon: Upload01,
    run: (actions) => {
      actions.upload("file");
    },
  },
  {
    label: "Import from URL",
    description: "We fetch the file from an address",
    icon: Link01,
    run: (actions) => {
      actions.upload("url");
    },
  },
  {
    label: "New folder",
    description: "In the folder you are in",
    icon: FolderPlus,
    run: (actions) => {
      actions.newFolder();
    },
  },
  {
    label: "New live stream",
    description: "A stream key for your encoder",
    icon: Signal01,
    run: (actions) => {
      actions.newLiveStream();
    },
  },
];
