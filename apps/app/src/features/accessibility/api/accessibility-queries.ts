import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const accessibility = api.api.v1.accessibility;

export type AccessibilityReport = Treaty.Data<(typeof accessibility.report)["get"]>;

export function accessibilityReportQueryOptions(orgId: string) {
  return queryOptions({
    // Under the library key, so caption reviews and video changes refresh it.
    queryKey: [...queryKeys.library(orgId), "accessibility-report"] as const,
    queryFn: async () => unwrap(await accessibility.report.get()),
  });
}

export type AccessibilityVideoList = Treaty.Data<(typeof accessibility.videos)["get"]>;
export type AccessibilityVideo = AccessibilityVideoList["videos"][number];
export type AccessibilityFilter = "attention" | "unreviewed" | "no-captions" | "audio-description-not-stated" | "all";

/** One page of the ready videos a filter keeps, newest first and 25 a page unless asked otherwise. */
export function accessibilityVideosQueryOptions(
  orgId: string,
  filter: AccessibilityFilter,
  page: number,
  view: { sort?: "newest" | "views"; limit?: number } = {},
) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "accessibility-videos", filter, page, view] as const,
    queryFn: async () => unwrap(await accessibility.videos.get({ query: { filter, page, ...view } })),
    placeholderData: keepPreviousData,
  });
}

/** Asks the AI to run again for one video, which makes its captions. */
export function useGenerateCaptions(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (videoId: string) => unwrap(await api.api.v1.videos({ id: videoId }).ai.rerun.post()),
    onSuccess: async () => {
      toast.success("Captions are being generated");
      await queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) });
    },
    onError: (error: unknown) => {
      console.error("could not generate captions", error);
      toast.error(errorMessage(error, "Could not generate captions"), { duration: Infinity });
    },
  });
}

/** Downloads every ready video's accessibility status as CSV (the request carries the session). */
export function useExportAccessibility() {
  return useMutation({
    mutationFn: async () => {
      const csv = unwrap(await accessibility["report.csv"].get());
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `accessibility-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
    onError: (error: unknown) => {
      console.error("could not export the accessibility report", error);
      toast.error(errorMessage(error, "Could not export the report"), { duration: Infinity });
    },
  });
}
