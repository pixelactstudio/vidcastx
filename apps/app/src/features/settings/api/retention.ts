import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { organizationExportsQueryOptions } from "#app/features/settings/api/data-exports";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type RetentionPatch = Parameters<typeof api.api.v1.organization.retention.patch>[0];
export type DiscoveryMatch = Treaty.Data<(typeof api.api.v1.organization.discovery)["get"]>["data"][number];

function dataKey(orgId: string) {
  return [...queryKeys.organizationSettings(orgId), "data"] as const;
}

/** The video retention policy and the organization's legal hold (MKT-18). */
export function retentionQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...dataKey(orgId), "retention"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.retention.get()),
  });
}

/** Videos with a legal hold of their own. */
export function legalHoldsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...dataKey(orgId), "legal-holds"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization["legal-holds"].get()).data,
  });
}

/** Every video matching `query`, trash included. */
export function discoveryQueryOptions(orgId: string, query: string) {
  return queryOptions({
    queryKey: [...dataKey(orgId), "discovery", query] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.discovery.get({ query: { q: query } })),
    enabled: query !== "",
  });
}

function reportError(what: string) {
  return (error: unknown) => {
    console.error(`Could not ${what}`, error);
    toast.error(errorMessage(error, `Could not ${what}`), { duration: Infinity });
  };
}

export function useUpdateRetention(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: RetentionPatch) => unwrap(await api.api.v1.organization.retention.patch(patch)),
    onSuccess: (settings) => {
      queryClient.setQueryData(retentionQueryOptions(orgId).queryKey, settings);
      toast.success("Retention saved");
    },
    onError: reportError("save the retention"),
  });
}

/** After a hold changes, the held list and any search showing it are stale. */
async function refreshHolds(queryClient: ReturnType<typeof useQueryClient>, orgId: string) {
  await queryClient.invalidateQueries({ queryKey: [...dataKey(orgId), "legal-holds"] });
  await queryClient.invalidateQueries({ queryKey: [...dataKey(orgId), "discovery"] });
}

function changedLabel(changed: number): string {
  return `${String(changed)} ${changed === 1 ? "video" : "videos"}`;
}

/** Put a hold on videos: by id, or every match of a search. */
export function usePlaceHolds(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (target: { videoIds: string[]; reason: string } | { query: string; reason: string }) =>
      "query" in target
        ? unwrap(await api.api.v1.organization.discovery.holds.post(target))
        : unwrap(await api.api.v1.organization["legal-holds"].post(target)),
    onSuccess: async ({ changed }) => {
      toast.success(`${changedLabel(changed)} ${changed === 1 ? "is" : "are"} now on hold`);
      await refreshHolds(queryClient, orgId);
    },
    onError: reportError("place the legal hold"),
  });
}

/** Lift the hold from videos. Owners only; the API refuses anyone else. */
export function useReleaseHolds(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (videoIds: string[]) =>
      unwrap(await api.api.v1.organization["legal-holds"].release.post({ videoIds })),
    onSuccess: async ({ changed }) => {
      toast.success(`The hold on ${changedLabel(changed)} is lifted`);
      await refreshHolds(queryClient, orgId);
    },
    onError: reportError("lift the legal hold"),
  });
}

/** Export every match of a search; it lists with the organization's exports. */
export function useExportMatches(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (query: string) => unwrap(await api.api.v1.organization.discovery.exports.post({ query })),
    onSuccess: async () => {
      toast.success("Export started", { description: "We email you when it is ready." });
      await queryClient.invalidateQueries({ queryKey: organizationExportsQueryOptions(orgId).queryKey });
    },
    onError: reportError("start the export"),
  });
}
