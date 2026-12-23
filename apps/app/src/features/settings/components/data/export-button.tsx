import { useQuery } from "@tanstack/react-query";
import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { organizationExportsQueryOptions, useRequestExport } from "#app/features/settings/api/data-exports";

/** Asks for one export of everything; off while one is being made. */
export function ExportButton({ orgId }: { orgId: string }) {
  const exports = useQuery(organizationExportsQueryOptions(orgId));
  const request = useRequestExport({ scope: "organization", orgId });
  const open = exports.data?.some((item) => item.status === "queued" || item.status === "running") ?? false;
  return (
    <Button
      disabled={!exports.data || open || request.isPending}
      onClick={() => {
        request.mutate();
      }}
    >
      <Download01 />
      Export everything
    </Button>
  );
}
