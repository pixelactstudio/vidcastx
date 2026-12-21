import { useQuery } from "@tanstack/react-query";

import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { trashQueryOptions } from "#app/features/videos";
import { reportsQueryOptions } from "#app/features/abuse-reports";

/** The small counts beside sidebar entries: videos in the trash and open abuse reports, by the entry's path. */
export function useNavCounts(): Partial<Record<string, number>> {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const trash = useQuery({ ...trashQueryOptions(orgId, 1, 1), select: (data) => data.total });
  const reports = useQuery({ ...reportsQueryOptions(orgId, "open"), enabled: canManage, select: (data) => data.open });
  return { "/trash": trash.data, "/reports": reports.data };
}
