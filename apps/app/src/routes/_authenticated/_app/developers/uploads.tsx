import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { DIRECT_UPLOAD_STATUSES, DirectUploadsPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/uploads")({
  validateSearch: z.object({
    status: z.enum(DIRECT_UPLOAD_STATUSES).optional().catch(undefined),
    page: z.number().int().positive().optional().catch(undefined),
  }),
  head: () => pageHead("Direct uploads"),
  component: DirectUploadsRoute,
});

function DirectUploadsRoute() {
  const { status, page = 1 } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <DirectUploadsPage
      page={page}
      status={status}
      onChange={(next) => {
        void navigate({
          search: { status: next.status, page: next.page === 1 ? undefined : next.page },
          replace: true,
        });
      }}
    />
  );
}
