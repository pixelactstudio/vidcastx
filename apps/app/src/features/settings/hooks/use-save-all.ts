import { createContext, useCallback, useRef, useState } from "react";

/** Where a section with unsaved changes offers its save to the page's one button; null withdraws it. */
export type RegisterSave = (id: string, save: (() => void) | null) => void;

export const SaveAllContext = createContext<RegisterSave | null>(null);

/** One "Save changes" button over several forms: it saves every one that has changes. */
export function useSaveAll() {
  const saves = useRef(new Map<string, () => void>());
  const [changed, setChanged] = useState(0);
  const register = useCallback<RegisterSave>((id, save) => {
    if (save) saves.current.set(id, save);
    else saves.current.delete(id);
    setChanged(saves.current.size);
  }, []);
  const saveAll = useCallback(() => {
    for (const save of saves.current.values()) save();
  }, []);
  return { register, saveAll, dirty: changed > 0 };
}
