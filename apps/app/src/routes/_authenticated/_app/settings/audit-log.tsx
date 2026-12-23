import { createFileRoute } from "@tanstack/react-router";

import { AuditLogPage } from "#app/features/audit-log";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/audit-log")({
  head: () => ({ meta: [{ title: "Audit log · Vidcastx" }] }),
  component: AuditLogPageRoute,
});

function AuditLogPageRoute() {
  return (
    <SettingsLayout>
      <AuditLogPage />
    </SettingsLayout>
  );
}
