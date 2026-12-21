import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { cn } from "@vidcastx/ui/lib/utils";

import { useActiveOrg } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings";

/** The sidebar's one-line health summary and the running version; the status itself is for owners only. */
export function SystemStatusLine() {
  const { id: orgId, role } = useActiveOrg();
  const status = useQuery({ ...systemStatusQueryOptions(orgId), enabled: role === "owner", retry: false });
  if (!status.data) return null;

  const { checks, issues, version } = status.data;
  const down = Object.values(checks).some((check) => check === "down");
  const errors = issues.filter((issue) => issue.severity === "error").length;
  const label = down
    ? "A service is down"
    : errors > 0
      ? `${errors} issue${errors === 1 ? "" : "s"} to fix`
      : "All systems normal";

  return (
    <Link
      to="/settings/system"
      className="hover:bg-sidebar-accent flex h-8 items-center gap-2 rounded-md px-2.5 text-xs font-medium transition-colors"
    >
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", down || errors > 0 ? "bg-status-failed" : "bg-status-ready")}
      />
      <span className="text-muted-foreground flex-1 truncate">{label}</span>
      <span className="text-quaternary font-mono font-normal">{version === "dev" ? "dev" : `v${version}`}</span>
    </Link>
  );
}
