import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SearchPage, SearchParamSchema } from "#app/features/search";

export const Route = createFileRoute("/_authenticated/_app/search")({
  validateSearch: z.object({ q: SearchParamSchema }),
  head: () => ({ meta: [{ title: "Search · VidcastX" }] }),
  component: SearchRoute,
});

function SearchRoute() {
  const { q } = Route.useSearch();
  return <SearchPage q={q} />;
}
