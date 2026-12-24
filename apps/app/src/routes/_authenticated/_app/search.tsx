import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SearchMatchSchema, SearchPage, SearchParamSchema, SearchScopeSchema } from "#app/features/search";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/search")({
  validateSearch: z.object({ q: SearchParamSchema, in: SearchScopeSchema, match: SearchMatchSchema }),
  head: () => pageHead("Search"),
  component: SearchRoute,
});

function SearchRoute() {
  const { q, in: scope, match } = Route.useSearch();
  return <SearchPage q={q} scope={scope} match={match} />;
}
