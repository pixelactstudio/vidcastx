import { useCallback, useContext, useMemo, useRef, useState } from "react";

import type { SaveRegistry } from "#app/features/settings/context/save-registry-context";
import type { SavePartState, SaveSummary } from "#app/features/settings/utils/save-form";
import { SaveRegistryContext } from "#app/features/settings/context/save-registry-context";
import { NOTHING_TO_SAVE, sameSummary, summarizeParts } from "#app/features/settings/utils/save-form";

/** The forms of a settings page behind one save bar: it saves every one that has changes. */
export function useSaveRegistryState(): SaveRegistry {
  const parts = useRef(new Map<string, SavePartState>());
  const [summary, setSummary] = useState<SaveSummary>(NOTHING_TO_SAVE);
  const [failed, setFailed] = useState(false);

  const register = useCallback<SaveRegistry["register"]>((id, part) => {
    if (part) parts.current.set(id, part);
    else parts.current.delete(id);
    const next = summarizeParts(parts.current.values());
    setSummary((previous) => (sameSummary(previous, next) ? previous : next));
    if (next.changed.length === 0) setFailed(false);
  }, []);

  const saveAll = useCallback(() => {
    setFailed(false);
    const dirty = [...parts.current.values()].filter((part) => part.dirty);
    void Promise.all(dirty.map((part) => part.save())).then((saved) => {
      if (saved.includes(false)) setFailed(true);
    });
  }, []);

  const discardAll = useCallback(() => {
    setFailed(false);
    for (const part of parts.current.values()) part.reset();
  }, []);

  return useMemo(
    () => ({ register, summary, failed, saveAll, discardAll }),
    [register, summary, failed, saveAll, discardAll],
  );
}

export function useSaveRegistry(): SaveRegistry {
  const registry = useContext(SaveRegistryContext);
  if (!registry) throw new Error("useSaveRegistry needs a SaveScope around it");
  return registry;
}
