import { useQuery } from "@tanstack/react-query";
import { File06 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { DataExport } from "#app/features/settings/api/data-exports";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { SettingsSection } from "#app/components/settings-section";
import { StatusBadge } from "#app/components/status-badge";
import {
  accountExportsQueryOptions,
  useDownloadExport,
  useRequestExport,
} from "#app/features/settings/api/data-exports";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { formatBytes, formatDate } from "#app/lib/format";

function details(item: DataExport): string {
  if (item.status === "failed") return item.error ?? "The export could not be written. Ask for it again.";
  if (item.status !== "ready") return `Asked for on ${formatDate(item.createdAt)}`;
  const parts = [`Made ${formatDate(item.completedAt ?? item.createdAt)}`, formatBytes(item.byteSize ?? 0)];
  if (item.expiresAt) parts.push(`Until ${formatDate(item.expiresAt)}`);
  return parts.join(" · ");
}

/** A copy of the signed-in person's own data, as a JSON file (DATA-08). */
export function YourDataSection({ userId }: { userId: string }) {
  const owner = { scope: "account", userId } as const;
  const exports = useQuery(accountExportsQueryOptions(userId));
  const request = useRequestExport(owner);
  const download = useDownloadExport(owner);
  const open = exports.data?.some((item) => item.status === "queued" || item.status === "running") ?? false;

  return (
    <SettingsSection
      id="export"
      title="Your data"
      description="A JSON file with your profile, sign-in methods, sessions, memberships and the videos you uploaded. We email you when it is ready. It lasts 7 days."
    >
      {exports.isPending ? <RowsSkeleton rows={1} /> : null}
      {exports.isLoadingError ? (
        <LoadError
          title="Your exports could not be loaded"
          error={exports.error}
          onRetry={() => {
            void exports.refetch();
          }}
        />
      ) : null}
      {exports.data && exports.data.length > 0 ? (
        <ul aria-label="Your exports" className="flex flex-col">
          {exports.data.map((item) => (
            <ListRow
              key={item.id}
              wrap
              lead={<IconTile small icon={File06} />}
              title="Your data"
              description={details(item)}
              end={
                item.status === "ready" ? (
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={download.isPending}
                    onClick={() => {
                      download.mutate(item.id);
                    }}
                  >
                    Download
                  </Button>
                ) : (
                  <StatusBadge status={item.status === "failed" ? "Failed" : "Preparing"} />
                )
              }
            />
          ))}
        </ul>
      ) : null}
      {exports.data ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={open || request.isPending}
          onClick={() => {
            request.mutate();
          }}
        >
          Export my data
        </Button>
      ) : null}
    </SettingsSection>
  );
}
