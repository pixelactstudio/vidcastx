import { useContext, useEffect, useId } from "react";

import { SaveAllContext } from "#app/features/settings/hooks/use-save-all";

/** Puts a form's save on the page's "Save changes" button while the form has changes. */
export function SaveRegistration({ dirty, onSave }: { dirty: boolean; onSave: () => void }) {
  const id = useId();
  const register = useContext(SaveAllContext);
  useEffect(() => {
    register?.(id, dirty ? onSave : null);
  });
  useEffect(
    () => () => {
      register?.(id, null);
    },
    [id, register],
  );
  return null;
}
