import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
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
  actioned: "Actioned",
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

/** Reports one page of the list shows, unless the person picks another size. */
export const REPORT_PAGE_SIZE = 10;

/** One page of the newest 200 reports in a state; `more` says that older ones exist beyond them. */
export function reportPageQueryOptions(orgId: string, filter: ReportFilter, page: number, limit = REPORT_PAGE_SIZE) {
  return queryOptions({
    queryKey: [...queryKeys.moderation(orgId), "reports", filter, page, limit] as const,
    queryFn: async () =>
      unwrap(await reports.get({ query: { page, limit, ...(filter === "all" ? {} : { status: filter }) } })),
    placeholderData: keepPreviousData,
  });
}

/** One report, with who decided it and how many others its video has. */
export function reportQueryOptions(orgId: string, reportId: string) {
  return queryOptions({
    queryKey: [...queryKeys.moderation(orgId), "report", reportId] as const,
    queryFn: async () => unwrap(await reports({ id: reportId }).get()),
  });
}

export type Resolution =
  | { status: "dismissed" | "open"; resolution?: string }
  | { status: "actioned"; resolution?: string; takeDown?: boolean };

const RESOLVED_COPY = {
  dismissed: "Report dismissed",
  actioned: "Report actioned",
  open: "Report reopened",
} as const satisfies Record<Resolution["status"], string>;

/** Dismisses, actions (optionally taking the video down) or reopens a report. */
export function useResolveReport() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async ({ reportId, body }: { reportId: string; body: Resolution }) =>
      unwrap(await reports({ id: reportId }).patch(body)),
    onSuccess: async ({ video }, { body }) => {
      if ("takeDown" in body && body.takeDown) {
        toast.success("Video taken down", {
          description: `“${video.title}” no longer plays anywhere. Its report is marked actioned.`,
          action: {
            label: "Open the video",
            onClick: () => {
              void navigate({ to: "/videos/$videoId", params: { videoId: video.id } });
            },
          },
        });
      } else {
        toast.success(RESOLVED_COPY[body.status]);
      }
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
