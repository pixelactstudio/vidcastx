import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const reports = api.api.v1.reports;

export type AbuseReport = Treaty.Data<(typeof reports)["get"]>["reports"][number];
export type ReportStatus = AbuseReport["status"];
export type ReportFilter = ReportStatus | "all";

export const REPORT_FILTERS = ["open", "actioned", "dismissed", "all"] as const satisfies readonly ReportFilter[];
export const REPORT_FILTER_LABELS = {
  open: "Open",
  actioned: "Dealt with",
  dismissed: "Dismissed",
  all: "All",
} as const satisfies Record<ReportFilter, string>;

export function reportsQueryOptions(orgId: string, filter: ReportFilter) {
  return queryOptions({
    queryKey: [...queryKeys.moderation(orgId), "reports", filter] as const,
    queryFn: async () => unwrap(await reports.get({ query: filter === "all" ? {} : { status: filter } })),
    placeholderData: keepPreviousData,
  });
}

export type Resolution =
  | { status: "dismissed" | "open"; resolution?: string }
  | { status: "actioned"; resolution?: string; takeDown?: boolean };

const RESOLVED_COPY = {
  dismissed: "Report dismissed",
  actioned: "Report marked dealt with",
  open: "Report reopened",
} as const satisfies Record<Resolution["status"], string>;

/** Dismisses, actions (optionally taking the video down) or reopens a report. */
export function useResolveReport() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async ({ reportId, body }: { reportId: string; body: Resolution }) =>
      unwrap(await reports({ id: reportId }).patch(body)),
    onSuccess: async (_report, { body }) => {
      toast.success("takeDown" in body && body.takeDown ? "Video taken down" : RESOLVED_COPY[body.status]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.moderation(orgId) }),
        // A takedown changes the video too.
        queryClient.invalidateQueries({ queryKey: queryKeys.videos(orgId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) }),
      ]);
    },
    onError: (error: unknown) => {
      console.error("could not resolve the report", error);
      toast.error(errorMessage(error, "Could not update the report"), { duration: Infinity });
    },
  });
}
