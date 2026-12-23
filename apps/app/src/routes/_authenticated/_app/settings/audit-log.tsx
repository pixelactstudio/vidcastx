import { createFileRoute } from "@tanstack/react-router";

import { AuditLogPage } from "#app/features/audit-log";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/audit-log")({
  head: () => pageHead("Audit log"),
  component: AuditLogPageRoute,
});

function AuditLogPageRoute() {
  return <AuditLogPage />;
}
