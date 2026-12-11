import { useQuery } from "@tanstack/react-query";
import { FileDown } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { organizationExportsQueryOptions, useRequestExport } from "#app/features/settings/api/data-exports";
import { ExportsList } from "#app/features/settings/components/exports-list";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";

/** Everything the organization holds, as one JSON file with links to the original videos (DATA-08). */
export function OrganizationExportSection({ orgId }: { orgId: string }) {
  const owner = { scope: "organization", orgId } as const;
  const exports = useQuery(organizationExportsQueryOptions(orgId));
  const request = useRequestExport(owner);
  const open = exports.data?.some((item) => item.status === "queued" || item.status === "running") ?? false;

  return (
    <div id="exports">
      <SettingsSection
        title="Export the organization"
        description="Members, folders, videos with their transcripts, captions, chapters and summaries, live streams, webhook endpoints and API keys. Secrets are left out; original files are links."
        footer={
          <>
            <SectionHint>We email you when it is ready. The file and its links last a week at most.</SectionHint>
            <Button
              variant="outline"
              size="sm"
              disabled={open || request.isPending}
              onClick={() => {
                request.mutate();
              }}
            >
              <FileDown />
              Export everything
            </Button>
          </>
        }
      >
        {exports.isPending ? <Skeleton className="h-12 w-full" /> : null}
        {exports.isError ? (
          <ErrorState
            title="Could not load the exports"
            error={exports.error}
            onRetry={() => {
              void exports.refetch();
            }}
          />
        ) : null}
        {exports.data && exports.data.length > 0 ? (
          <ExportsList owner={owner} exports={exports.data} label="Exports" />
        ) : null}
      </SettingsSection>
    </div>
  );
}
