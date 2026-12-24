import { createFileRoute } from "@tanstack/react-router";

import { TrashPage } from "#app/features/library";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/trash")({
  head: () => pageHead("Trash"),
  component: TrashPage,
});
