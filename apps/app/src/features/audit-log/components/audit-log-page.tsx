import { useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Download01, FilterLines, Key01, SearchLg, Server01 } from "@untitledui/icons";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Input } from "@vidcastx/ui/components/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { AuditEvent, AuditFilters } from "#app/features/audit-log/api/audit-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { auditEventsQueryOptions, useExportAuditEvents } from "#app/features/audit-log/api/audit-queries";
import { actionLabel, actorName, daysAgoDate, detailsText } from "#app/features/audit-log/utils/audit-format";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { formatDateTime } from "#app/lib/format";
import { initialsOf } from "#app/lib/initials";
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

const NO_FILTERS: AuditFilters = { targetType: "", actorUserId: "", action: "", since: "" };

/** How far back to look; `date` asks for a day. */
const PERIODS = [
  { value: "", label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "date", label: "Since a date" },
] as const;

interface Member {
  userId: string;
  name: string;
  image: string | null;
}

function FilterBar({
  filters,
  members,
  onChange,
}: {
  filters: AuditFilters;
  members: Member[];
  onChange: (next: AuditFilters) => void;
}) {
  const [period, setPeriod] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <NativeSelect
        aria-label="Show"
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
      <NativeSelect
        aria-label="Person"
        value={filters.actorUserId}
        onChange={(event) => {
          onChange({ ...filters, actorUserId: event.target.value });
        }}
      >
        <NativeSelectOption value="">Any person</NativeSelectOption>
        {members.map((member) => (
          <NativeSelectOption key={member.userId} value={member.userId}>
            {member.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <InputGroup className="min-w-56 flex-1">
        <InputGroupAddon>
          <SearchLg />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Action"
          placeholder="member.role_changed"
          className="font-mono"
          value={filters.action}
          onChange={(event) => {
            onChange({ ...filters, action: event.target.value });
          }}
        />
      </InputGroup>
      <NativeSelect
        aria-label="Period"
        value={period}
        onChange={(event) => {
          const next = event.target.value;
          setPeriod(next);
          if (next !== "date") onChange({ ...filters, since: next === "" ? "" : daysAgoDate(Number(next)) });
        }}
      >
        {PERIODS.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {period === "date" ? (
        <Input
          type="date"
          aria-label="Since"
          className="w-auto"
          value={filters.since}
          onChange={(event) => {
            onChange({ ...filters, since: event.target.value });
          }}
        />
      ) : null}
    </div>
  );
}

function ActorIcon({ event, image }: { event: AuditEvent; image: string | null }) {
  if (event.actorType === "api_key" || event.actorType === "system") {
    const Icon = event.actorType === "api_key" ? Key01 : Server01;
    return (
      <span
        aria-hidden
        className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full"
      >
        <Icon className="size-3.5" />
      </span>
    );
  }
  return (
    <Avatar size="sm" aria-hidden>
      {image ? <AvatarImage src={image} alt="" /> : null}
      <AvatarFallback>{initialsOf(actorName(event.actorLabel))}</AvatarFallback>
    </Avatar>
  );
}

function EventRow({ event, image }: { event: AuditEvent; image: string | null }) {
  const details = detailsText(event.details);
  const target = event.targetLabel ?? event.targetId;
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2.5">
          <ActorIcon event={event} image={image} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium" title={event.actorLabel}>
              {actorName(event.actorLabel)}
            </p>
            {event.actorType === "user" ? null : (
              <p className="text-muted-foreground text-xs">{ACTOR_LABELS[event.actorType]}</p>
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="whitespace-normal">
        <p className="text-sm font-medium">
          {actionLabel(event.action)}
          {target ? ` · ${target}` : ""}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {event.action}
          </Badge>
          {details ? <span className="text-muted-foreground text-xs break-words">{details}</span> : null}
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        <time dateTime={new Date(event.createdAt).toISOString()}>{formatDateTime(event.createdAt)}</time>
      </TableCell>
      <TableCell className="text-muted-foreground font-mono text-sm">{event.ipAddress ?? "–"}</TableCell>
    </TableRow>
  );
}

function EventsTable({ events, members }: { events: AuditEvent[]; members: Member[] }) {
  const images = new Map(members.map((member) => [member.userId, member.image]));
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="w-52">Who</TableHead>
            <TableHead>What</TableHead>
            <TableHead className="w-44">When</TableHead>
            <TableHead className="w-36">IP address</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((event) => (
            <EventRow key={event.id} event={event} image={images.get(event.actorUserId ?? "") ?? null} />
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
  // Clearing the filters also resets the bar's own period choice: a new key mounts it afresh.
  const [cleared, setCleared] = useState(0);
  const memberList = useQuery({ ...membersQueryOptions(orgId), enabled: canManage });
  const members = (memberList.data ?? []).map((member) => ({
    userId: member.userId,
    name: member.user.name,
    image: member.user.image ?? null,
  }));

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
            <Download01 />
            Export CSV
          </Button>
        }
      />
      <FilterBar key={cleared} filters={filters} members={members} onChange={setFilters} />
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
        <EmptyState icon={FilterLines} title="No events" description="Nothing matches these filters yet.">
          {filters === NO_FILTERS ? null : (
            <Button
              variant="outline"
              onClick={() => {
                setFilters(NO_FILTERS);
                setCleared(cleared + 1);
              }}
            >
              Clear filters
            </Button>
          )}
        </EmptyState>
      ) : null}
      {rows.length > 0 ? <EventsTable events={rows} members={members} /> : null}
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
