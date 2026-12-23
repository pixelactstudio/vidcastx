import type { Treaty } from "@elysiajs/eden";
import { infiniteQueryOptions, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** One audit record as the API returns it. */
export type AuditEvent = Treaty.Data<(typeof api.api.v1)["audit-events"]["get"]>["events"][number];

/** The filters the page offers; empty strings mean no filter. */
export interface AuditFilters {
  targetType: string;
  /** A member's user ID. */
  actorUserId: string;
  action: string;
  /** A day, `YYYY-MM-DD`, in the viewer's time zone. */
  since: string;
}

const PAGE_SIZE = 50;

/** The API's query for the filters: empty values left out, the day turned into an instant. */
export function auditQuery(filters: AuditFilters) {
  const action = filters.action.trim();
  return {
    ...(filters.targetType === "" ? {} : { targetType: filters.targetType }),
    ...(filters.actorUserId === "" ? {} : { actorUserId: filters.actorUserId }),
    ...(action === "" ? {} : { action }),
    ...(filters.since === "" ? {} : { since: new Date(`${filters.since}T00:00:00`).toISOString() }),
  };
}

export function auditEventsQueryOptions(orgId: string, filters: AuditFilters) {
  return infiniteQueryOptions({
    queryKey: [...queryKeys.audit(orgId), "events", filters] as const,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.api.v1["audit-events"].get({
          query: { ...auditQuery(filters), limit: PAGE_SIZE, ...(pageParam === null ? {} : { cursor: pageParam }) },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

function saveCsv(csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "audit-log.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Downloads the filtered events as CSV (at most 10,000, newest first). */
export function useExportAuditEvents() {
  return useMutation({
    mutationFn: async (filters: AuditFilters) =>
      unwrap(await api.api.v1["audit-events"].export.get({ query: auditQuery(filters) })),
    onSuccess: (csv) => {
      saveCsv(csv);
    },
    onError: (error) => {
      console.error("Could not export the audit log", error);
      toast.error(errorMessage(error, "Could not export the audit log"), { duration: Infinity });
    },
  });
}
