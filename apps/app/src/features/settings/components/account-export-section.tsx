import { useQuery } from "@tanstack/react-query";
import { FileDownload02 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { accountExportsQueryOptions, useRequestExport } from "#app/features/settings/api/data-exports";
import { ExportsList } from "#app/features/settings/components/exports-list";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";

/** A copy of the signed-in person's own data, as a JSON file (DATA-08). */
export function AccountExportSection({ userId }: { userId: string }) {
  const owner = { scope: "account", userId } as const;
  const exports = useQuery(accountExportsQueryOptions(userId));
  const request = useRequestExport(owner);
  const open = exports.data?.some((item) => item.status === "queued" || item.status === "running") ?? false;

  return (
    <div id="export">
      <SettingsSection
        title="Export your data"
        description="A JSON file with your profile, sign-in methods, sessions, memberships and the videos you uploaded."
        footer={
          <>
            <SectionHint>We email you when it is ready. Each export can be downloaded for a week at most.</SectionHint>
            <Button
              variant="outline"
              size="sm"
              disabled={open || request.isPending}
              onClick={() => {
                request.mutate();
              }}
            >
              <FileDownload02 />
              Request export
            </Button>
          </>
        }
      >
        {exports.isPending ? <Skeleton className="h-12 w-full" /> : null}
        {exports.isError ? (
          <ErrorState
            title="Could not load your exports"
            error={exports.error}
            onRetry={() => {
              void exports.refetch();
            }}
          />
        ) : null}
        {exports.data && exports.data.length > 0 ? (
          <ExportsList owner={owner} exports={exports.data} label="Your exports" />
        ) : null}
      </SettingsSection>
    </div>
  );
}
