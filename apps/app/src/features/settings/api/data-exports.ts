import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type DataExport = Treaty.Data<(typeof api.api.v1.organization.exports)["get"]>["data"][number];

/** Poll while an export is being written, so it turns ready without a reload. */
function pollWhileOpen(exports: DataExport[] | undefined): number | false {
  return exports?.some((item) => item.status === "queued" || item.status === "running") ? 5000 : false;
}

/** The organization's exports, whole-organization and discovery ones (DATA-08, MKT-18). */
export function organizationExportsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.organizationSettings(orgId), "exports"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.exports.get()).data,
    refetchInterval: (query) => pollWhileOpen(query.state.data),
  });
}

/** The signed-in person's exports of their own data. */
export function accountExportsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "exports"] as const,
    queryFn: async () => unwrap(await api.api.v1.me.exports.get()).data,
    refetchInterval: (query) => pollWhileOpen(query.state.data),
  });
}

/** Whose exports a hook works on. */
export type ExportOwner = { scope: "organization"; orgId: string } | { scope: "account"; userId: string };

function listKey(owner: ExportOwner) {
  return owner.scope === "organization"
    ? organizationExportsQueryOptions(owner.orgId).queryKey
    : accountExportsQueryOptions(owner.userId).queryKey;
}

async function requestExport(owner: ExportOwner) {
  return owner.scope === "organization"
    ? unwrap(await api.api.v1.organization.exports.post())
    : unwrap(await api.api.v1.me.exports.post());
}

/** Ask for a new export; it shows in the list as queued. */
export function useRequestExport(owner: ExportOwner) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => requestExport(owner),
    onSuccess: async () => {
      toast.success("Export started", { description: "We email you when it is ready." });
      await queryClient.invalidateQueries({ queryKey: listKey(owner) });
    },
    onError: (error) => {
      console.error("Could not start the export", error);
      toast.error("Could not start the export", {
        description: errorMessage(error, "The server did not answer."),
        duration: Infinity,
      });
    },
  });
}

async function downloadUrl(owner: ExportOwner, id: string) {
  const response =
    owner.scope === "organization"
      ? await api.api.v1.organization.exports({ id }).download.get()
      : await api.api.v1.me.exports({ id }).download.get();
  return unwrap(response).url;
}

/** Fetch a short-lived link to a ready export and open it. */
export function useDownloadExport(owner: ExportOwner) {
  return useMutation({
    mutationFn: async (id: string) => downloadUrl(owner, id),
    onSuccess: (url) => {
      window.location.assign(url);
    },
    onError: (error) => {
      console.error("Could not download the export", error);
      toast.error(errorMessage(error, "Could not download the export"), { duration: Infinity });
    },
  });
}
