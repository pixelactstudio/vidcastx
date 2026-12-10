import { createFileRoute } from "@tanstack/react-router";

import { DirectUploadsPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/uploads")({
  head: () => ({ meta: [{ title: "Direct uploads · Vidcastx" }] }),
  component: DirectUploadsPage,
});
