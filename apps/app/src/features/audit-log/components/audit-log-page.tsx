import { useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ClockRewind, Download01, SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { AuditChoice } from "#app/features/audit-log/constants/audit-terms";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { auditEventsQueryOptions, useExportAuditEvents } from "#app/features/audit-log/api/audit-queries";
import { AuditEvents } from "#app/features/audit-log/components/audit-events";
import { AuditFilterBar } from "#app/features/audit-log/components/audit-filters";
import { NO_CHOICE } from "#app/features/audit-log/constants/audit-terms";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { formatDate } from "#app/lib/format";
import { useDebouncedValue } from "#app/lib/use-debounced-value";

function Description() {
  return (
    <>
      <span className="max-md:hidden">
        Who changed members, keys, settings, videos, webhooks and live streams, and when.
      </span>
      <span className="md:hidden">Who changed what, and when.</span>
    </>
  );
}

/** How far the list reaches, and whether that is everything. */
function reach(count: number, oldest: Date | string | undefined, more: boolean, since: string): string {
  if (more) return oldest ? `Events back to ${formatDate(oldest)}` : "";
  const events = `${count.toLocaleString("en-US")} ${count === 1 ? "event" : "events"}`;
  return `${events}${since ? ` since ${formatDate(`${since}T00:00:00`)}` : ""}. These are all.`;
}

function AuditLog() {
  const { id: orgId } = useActiveOrg();
  const [choice, setChoice] = useState<AuditChoice>(NO_CHOICE);
  const applied = useDebouncedValue(choice, 300);
  const events = useInfiniteQuery({
    ...auditEventsQueryOptions(orgId, applied.filters),
    placeholderData: keepPreviousData,
  });
  const exportCsv = useExportAuditEvents();
  const memberList = useQuery(membersQueryOptions(orgId));
  const members = (memberList.data ?? []).map((member) => ({ userId: member.userId, name: member.user.name }));

  const rows = events.data?.pages.flatMap((page) => page.events) ?? [];
  const names = Object.fromEntries((events.data?.pages ?? []).flatMap((page) => Object.entries(page.names)));
  const narrowed = Object.values(applied.filters).some((value) => value !== "");
  const none = events.data !== undefined && rows.length === 0;
  // Nothing has happened yet: there is nothing to narrow or export.
  const untouched = none && !narrowed;

  function body() {
    if (events.isPending) return <AuditEvents events={[]} names={names} loading={8} />;
    if (events.isLoadingError) {
      return (
        <ErrorState
          title="The audit log could not be loaded"
          error={events.error}
          note="Nothing is lost."
          onRetry={() => {
            void events.refetch();
          }}
        />
      );
    }
    if (untouched) {
      return (
        <EmptyState
          icon={ClockRewind}
          title="No events yet"
          description="Changes to members, keys, settings, videos, webhooks and live streams are written down here from now on."
        />
      );
    }
    if (none) {
      return (
        <EmptyState icon={SearchLg} title="No events match" description="Choose another action or an earlier day.">
          <Button
            variant="outline"
            onClick={() => {
              setChoice(NO_CHOICE);
            }}
          >
            Clear filters
          </Button>
        </EmptyState>
      );
    }
    return (
      <>
        <AuditEvents events={rows} names={names} />
        <div className="flex flex-wrap items-center justify-center gap-4">
          <p aria-live="polite" className="text-muted-foreground text-sm tabular-nums">
            {reach(rows.length, rows.at(-1)?.createdAt, events.hasNextPage, applied.filters.since)}
          </p>
          {events.hasNextPage ? (
            <Button
              variant="outline"
              className="max-md:h-11 max-md:w-full max-md:text-base"
              disabled={events.isFetchingNextPage}
              onClick={() => {
                void events.fetchNextPage();
              }}
            >
              Load older events
            </Button>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        description={<Description />}
        actions={
          untouched ? undefined : (
            <Button
              variant="outline"
              className="max-md:hidden"
              disabled={exportCsv.isPending}
              onClick={() => {
                exportCsv.mutate(applied.filters);
              }}
            >
              {exportCsv.isPending ? <Spinner /> : <Download01 />}
              {exportCsv.isPending ? "Exporting" : "Export CSV"}
            </Button>
          )
        }
      />
      {untouched ? null : <AuditFilterBar choice={choice} members={members} onChange={setChoice} />}
      {body()}
    </>
  );
}

/** Who changed what in the organization, newest first, with filters and a CSV export (MKT-15). */
export function AuditLogPage() {
  const canManage = useCanManage();
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      {canManage ? (
        <AuditLog />
      ) : (
        <>
          <PageHeader title="Audit log" description={<Description />} />
          <RestrictedState what="the audit log" need="if you need to see a change" />
        </>
      )}
    </div>
  );
}
