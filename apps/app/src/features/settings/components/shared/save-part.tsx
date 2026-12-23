import { useEffect, useId } from "react";

import type { SavePartState } from "#app/features/settings/utils/save-form";
import { useSaveRegistry } from "#app/features/settings/hooks/use-save-registry";

/** Puts a form on the page's save bar. */
export function SavePart(part: SavePartState) {
  const id = useId();
  const { register } = useSaveRegistry();
  useEffect(() => {
    register(id, part);
  });
  useEffect(
    () => () => {
      register(id, null);
    },
    [id, register],
  );
  return null;
}
