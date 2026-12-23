import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SearchMatchSchema, SearchPage, SearchParamSchema, SearchScopeSchema } from "#app/features/search";

export const Route = createFileRoute("/_authenticated/_app/search")({
  validateSearch: z.object({ q: SearchParamSchema, in: SearchScopeSchema, match: SearchMatchSchema }),
  head: () => ({ meta: [{ title: "Search · Vidcastx" }] }),
  component: SearchRoute,
});

function SearchRoute() {
  const { q, in: scope, match } = Route.useSearch();
  return <SearchPage q={q} scope={scope} match={match} />;
}
