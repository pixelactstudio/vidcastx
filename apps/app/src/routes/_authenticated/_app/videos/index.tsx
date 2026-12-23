import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import type { AllVideosFilters } from "#app/features/library";
import {
  ACCESS_FILTERS,
  AllVideosPage,
  CREATED_RANGES,
  LIBRARY_VIEWS,
  PAGE_SIZES,
  REVIEW_STATES,
  VIDEO_TYPES,
} from "#app/features/library";
import { VIDEO_STATUSES } from "#app/features/videos";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/videos/")({
  // A mangled parameter falls back to its default rather than showing an error page.
  validateSearch: z.object({
    page: z.coerce.number().int().min(1).optional().catch(undefined),
    limit: z.coerce.number().pipe(z.literal(PAGE_SIZES)).optional().catch(undefined),
    status: z.enum(VIDEO_STATUSES).optional().catch(undefined),
    created: z.enum(CREATED_RANGES).optional().catch(undefined),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    externalId: z.string().trim().min(1).max(128).optional().catch(undefined),
    review: z.enum(REVIEW_STATES).optional().catch(undefined),
    tag: z.string().trim().min(1).max(50).optional().catch(undefined),
    type: z.enum(VIDEO_TYPES).optional().catch(undefined),
    access: z.enum(ACCESS_FILTERS).optional().catch(undefined),
    view: z.enum(LIBRARY_VIEWS).optional().catch(undefined),
  }),
  head: () => pageHead("All videos"),
  component: AllVideosRoute,
});

function AllVideosRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters: AllVideosFilters = {
    page: search.page ?? 1,
    limit: search.limit ?? 20,
    status: search.status,
    created: search.created ?? "any",
    q: search.q,
    externalId: search.externalId,
    review: search.review,
    tag: search.tag,
    access: search.access,
    type: search.type,
    view: search.view ?? "list",
  };

  return (
    <AllVideosPage
      filters={filters}
      onFiltersChange={(change, options) => {
        const next = { ...filters, ...change };
        // Defaults stay out of the URL, so the plain page keeps a plain address.
        void navigate({
          search: {
            page: next.page === 1 ? undefined : next.page,
            limit: next.limit === 20 ? undefined : next.limit,
            status: next.status,
            created: next.created === "any" ? undefined : next.created,
            q: next.q,
            externalId: next.externalId,
            review: next.review,
            tag: next.tag,
            access: next.access,
            type: next.type,
            view: next.view === "list" ? undefined : next.view,
          },
          replace: options?.replace ?? change.page === undefined,
        });
      }}
    />
  );
}
