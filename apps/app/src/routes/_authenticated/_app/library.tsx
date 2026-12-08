import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { FOLDER_ID_PATTERN, LibraryPage } from "#app/features/library";

export const Route = createFileRoute("/_authenticated/_app/library")({
  // A mangled `folder` parameter shows the library root rather than an error page.
  validateSearch: z.object({ folder: z.string().regex(FOLDER_ID_PATTERN).optional().catch(undefined) }),
  head: () => ({ meta: [{ title: "Library · VidcastX" }] }),
  component: LibraryRoute,
});

function LibraryRoute() {
  const { folder } = Route.useSearch();
  return <LibraryPage key={folder ?? "root"} folderId={folder ?? null} />;
}
