import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";

/** The server's status as the System page shows it. */
export type SystemStatus = Treaty.Data<(typeof api.api.v1.system.status)["get"]>;
export type SystemIssue = SystemStatus["issues"][number];

/** The instance's status: not tied to one organization's data, but only an owner may read it. */
export function systemStatusQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: ["org", orgId, "system-status"] as const,
    queryFn: async () => unwrap(await api.api.v1.system.status.get()),
    staleTime: 30_000,
  });
}
