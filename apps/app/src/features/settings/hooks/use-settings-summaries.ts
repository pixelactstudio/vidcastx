import { useQuery } from "@tanstack/react-query";

import { organizationUsageQueryOptions } from "#app/features/analytics";
import { invitationsQueryOptions, membersQueryOptions } from "#app/features/members";
import { childOrganizationsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { ltiPlatformsQueryOptions } from "#app/features/settings/api/lti-platforms";
import { formatBytes } from "#app/lib/format";

function counted(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** A line about each settings page, with its number once that is known. Keyed by the page's address. */
export function useSettingsSummaries(): Record<string, string> {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const members = useQuery(membersQueryOptions(orgId));
  const invitations = useQuery({ ...invitationsQueryOptions(orgId), enabled: canManage });
  const children = useQuery({ ...childOrganizationsQueryOptions(orgId), enabled: canManage });
  const usage = useQuery({ ...organizationUsageQueryOptions(orgId, "this-month"), enabled: canManage });
  const platforms = useQuery({ ...ltiPlatformsQueryOptions(orgId), enabled: canManage });

  const invited = invitations.data?.length ?? 0;
  const people = members.data ? counted(members.data.length, "person", "people") : "People and their roles";
  const stored = usage.data?.storage.bytes;

  return {
    "/settings/organization": "Name, email domains, two-factor",
    "/settings/defaults": "What new videos and streams start with",
    "/members": invited > 0 ? `${people}, ${String(invited)} invited` : people,
    "/settings/sub-organizations": children.data
      ? counted(children.data.length, "organization", "organizations")
      : "Separate libraries for teams or clients",
    "/settings/data": "Exports, retention, legal hold",
    "/settings/usage": typeof stored === "number" ? `${formatBytes(stored)} stored` : "Storage and playback",
    "/settings/ai": "Limits, cost, instructions",
    "/settings/lms": platforms.data ? `${String(platforms.data.data.length)} connected` : "Canvas, Moodle and others",
    "/settings/audit-log": "Who changed what",
    "/settings/account": "Profile, sign-in, emails",
    "/settings/system": "Only owners",
  };
}
