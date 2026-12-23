import { useEffect } from "react";

/** Tells the page a form holds unsaved changes, and takes it back when the form goes away. */
export function useReportDirty(dirty: boolean, onChange: ((dirty: boolean) => void) | undefined) {
  useEffect(() => {
    onChange?.(dirty);
    return () => {
      onChange?.(false);
    };
  }, [dirty, onChange]);
}
