import { useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Download, ScrollText } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { AuditEvent, AuditFilters } from "#app/features/audit-log/api/audit-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { auditEventsQueryOptions, useExportAuditEvents } from "#app/features/audit-log/api/audit-queries";
import { actionLabel, detailsText } from "#app/features/audit-log/utils/audit-format";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { formatDateTime } from "#app/lib/format";
import { useDebouncedValue } from "#app/lib/use-debounced-value";

const TARGET_TYPES = [
  { value: "", label: "Everything" },
  { value: "member", label: "Members" },
  { value: "invitation", label: "Invitations" },
  { value: "api_key", label: "API keys" },
  { value: "webhook", label: "Webhooks" },
  { value: "video", label: "Videos" },
  { value: "live_stream", label: "Live streams" },
  { value: "organization", label: "Organization and settings" },
  { value: "domain", label: "Email domains" },
  { value: "user", label: "Accounts" },
] as const;

const ACTOR_LABELS: Record<AuditEvent["actorType"], string> = {
  user: "Person",
  api_key: "API key",
  instance_admin: "Instance admin",
  system: "System",
};

const NO_FILTERS: AuditFilters = { targetType: "", action: "", since: "" };

function FilterBar({ filters, onChange }: { filters: AuditFilters; onChange: (next: AuditFilters) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field>
        <FieldLabel htmlFor="audit-target">Show</FieldLabel>
        <NativeSelect
          id="audit-target"
          value={filters.targetType}
          onChange={(event) => {
            onChange({ ...filters, targetType: event.target.value });
          }}
        >
          {TARGET_TYPES.map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="audit-action">Action</FieldLabel>
        <Input
          id="audit-action"
          placeholder="member.role_changed"
          value={filters.action}
          onChange={(event) => {
            onChange({ ...filters, action: event.target.value });
          }}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="audit-since">Since</FieldLabel>
        <Input
          id="audit-since"
          type="date"
          value={filters.since}
          onChange={(event) => {
            onChange({ ...filters, since: event.target.value });
          }}
        />
      </Field>
    </div>
  );
}

function EventRow({ event }: { event: AuditEvent }) {
  const details = detailsText(event.details);
  return (
    <TableRow>
      <TableCell className="text-muted-foreground align-top text-sm whitespace-nowrap">
        <time dateTime={new Date(event.createdAt).toISOString()}>{formatDateTime(event.createdAt)}</time>
      </TableCell>
      <TableCell className="align-top">
        <p className="truncate text-sm">{event.actorLabel}</p>
        <p className="text-muted-foreground text-sm">
          {ACTOR_LABELS[event.actorType]}
          {event.ipAddress ? ` · ${event.ipAddress}` : ""}
        </p>
      </TableCell>
      <TableCell className="align-top">
        <p className="text-sm font-medium">{actionLabel(event.action)}</p>
        <p className="text-muted-foreground font-mono text-sm">{event.action}</p>
      </TableCell>
      <TableCell className="hidden align-top md:table-cell">
        <div className="flex items-center gap-2">
          <Badge variant="outline">{event.targetType}</Badge>
          <span className="truncate text-sm">{event.targetLabel ?? event.targetId ?? ""}</span>
        </div>
        {details ? <p className="text-muted-foreground mt-1 text-sm break-words">{details}</p> : null}
      </TableCell>
    </TableRow>
  );
}

function EventsTable({ events }: { events: AuditEvent[] }) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="w-44">When</TableHead>
            <TableHead className="w-56">Who</TableHead>
            <TableHead>What</TableHead>
            <TableHead className="hidden md:table-cell">On</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Who changed what in the organization, newest first, with filters and a CSV export (MKT-15). */
export function AuditLogPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const [filters, setFilters] = useState<AuditFilters>(NO_FILTERS);
  const applied = useDebouncedValue(filters, 300);
  const events = useInfiniteQuery({
    ...auditEventsQueryOptions(orgId, applied),
    enabled: canManage,
    placeholderData: keepPreviousData,
  });
  const exportCsv = useExportAuditEvents();

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Audit log" />
        <RestrictedState what="the audit log" />
      </div>
    );
  }

  const rows = events.data?.pages.flatMap((page) => page.events) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit log"
        description="Who changed members, keys, settings, videos, webhooks and live streams, and when."
        actions={
          <Button
            variant="outline"
            disabled={exportCsv.isPending}
            onClick={() => {
              exportCsv.mutate(applied);
            }}
          >
            <Download />
            Export CSV
          </Button>
        }
      />
      <FilterBar filters={filters} onChange={setFilters} />
      {events.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {events.isError ? (
        <ErrorState
          title="Could not load the audit log"
          error={events.error}
          onRetry={() => {
            void events.refetch();
          }}
        />
      ) : null}
      {events.data && rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="No events" description="Nothing matches these filters yet." />
      ) : null}
      {rows.length > 0 ? <EventsTable events={rows} /> : null}
      {events.hasNextPage ? (
        <Button
          variant="outline"
          className="self-center"
          disabled={events.isFetchingNextPage}
          onClick={() => {
            void events.fetchNextPage();
          }}
        >
          Load older events
        </Button>
      ) : null}
    </div>
  );
}
