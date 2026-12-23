import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { z } from "zod";

import { FOLDER_ID_PATTERN, LIBRARY_SORTS, LIBRARY_VIEWS, LibraryPage } from "#app/features/library";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/library")({
  // A mangled parameter falls back to its default rather than showing an error page.
  validateSearch: z.object({
    folder: z.string().regex(FOLDER_ID_PATTERN).optional().catch(undefined),
    view: z.enum(LIBRARY_VIEWS).optional().catch(undefined),
    sort: z.enum(LIBRARY_SORTS).optional().catch(undefined),
  }),
  // Opening another folder keeps the chosen view and order.
  search: { middlewares: [retainSearchParams(["view", "sort"])] },
  head: () => pageHead("Library"),
  component: LibraryRoute,
});

function LibraryRoute() {
  const { folder, view, sort } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LibraryPage
      key={folder ?? "root"}
      folderId={folder ?? null}
      view={view ?? "grid"}
      sort={sort ?? "newest"}
      onViewChange={(next) => {
        void navigate({
          search: (previous) => ({ ...previous, view: next === "grid" ? undefined : next }),
          replace: true,
        });
      }}
      onSortChange={(next) => {
        void navigate({
          search: (previous) => ({ ...previous, sort: next === "newest" ? undefined : next }),
          replace: true,
        });
      }}
    />
  );
}
