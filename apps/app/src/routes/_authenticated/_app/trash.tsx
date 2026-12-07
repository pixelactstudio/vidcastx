import { createFileRoute } from "@tanstack/react-router";

import { TrashPage } from "#app/features/library";

export const Route = createFileRoute("/_authenticated/_app/trash")({
  head: () => ({ meta: [{ title: "Trash · VidcastX" }] }),
  component: TrashPage,
});
