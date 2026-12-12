import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation } from "@tanstack/react-query";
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
      toast.error(errorMessage(error, "Could not export the report"));
    },
  });
}
