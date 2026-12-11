import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** The active organization's settings: defaults for new videos and streams, AI, trash, tokens and branding. */
export function organizationSettingsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: queryKeys.organizationSettings(orgId),
    queryFn: async () => unwrap(await api.api.v1.organization.settings.get()),
  });
}
