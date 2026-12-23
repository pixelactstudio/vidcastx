import type { ReactNode } from "react";

import { useSaveRegistry } from "#app/features/settings/hooks/use-save-registry";

/** The fields of one section; Enter saves everything on the page that changed. */
export function SectionForm({ children }: { children: ReactNode }) {
  const { saveAll } = useSaveRegistry();
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        saveAll();
      }}
    >
      {children}
      {/* Without a submit button a form of several fields ignores Enter. */}
      <button type="submit" hidden />
    </form>
  );
}
