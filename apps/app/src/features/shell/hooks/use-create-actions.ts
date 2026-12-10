import { use } from "react";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { CreateActionsContext } from "#app/features/shell/context/create-actions-context";

/** Ways to start creating something. Only valid below the app shell. */
export function useCreateActions(): CreateActions {
  const value = use(CreateActionsContext);
  if (!value) throw new Error("useCreateActions must be used inside the app shell");
  return value;
}
