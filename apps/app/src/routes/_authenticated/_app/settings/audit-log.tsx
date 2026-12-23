import { createFileRoute } from "@tanstack/react-router";

import { AuditLogPage } from "#app/features/audit-log";

export const Route = createFileRoute("/_authenticated/_app/settings/audit-log")({
  head: () => ({ meta: [{ title: "Audit log · Vidcastx" }] }),
  component: AuditLogPageRoute,
});

function AuditLogPageRoute() {
  return <AuditLogPage />;
}
