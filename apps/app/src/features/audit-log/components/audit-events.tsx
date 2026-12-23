import type { ReactNode } from "react";

import type { Column } from "#app/components/data-table";
import type { AuditEvent } from "#app/features/audit-log/api/audit-queries";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import {
  ACTOR_KINDS,
  actionLabel,
  actorName,
  capitalize,
  detailsSentence,
  targetLine,
} from "#app/features/audit-log/utils/audit-format";
import { formatWhen } from "#app/lib/format";

function When({ at }: { at: AuditEvent["createdAt"] }) {
  return <time dateTime={new Date(at).toISOString()}>{formatWhen(at)}</time>;
}

function TwoLines({ first, second }: { first: ReactNode; second: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-foreground font-medium wrap-anywhere">{first}</span>
      <span className="text-muted-foreground wrap-anywhere">{second}</span>
    </div>
  );
}

// The set widths need 720px before "On" has any: under 1280 the columns size themselves.
function columns(names: Record<string, string>): readonly Column<AuditEvent>[] {
  return [
    {
      key: "when",
      header: "When",
      className: "w-36 max-xl:w-24 max-xl:whitespace-normal",
      cell: (event) => <When at={event.createdAt} />,
    },
    {
      key: "who",
      header: "Who",
      className: "w-64 whitespace-normal max-xl:w-auto",
      cell: (event) => (
        <TwoLines
          // A name breaks between its words: the column is narrow from 768.
          first={
            <span title={event.actorLabel} className="wrap-break-word">
              {actorName(event.actorLabel)}
            </span>
          }
          second={[ACTOR_KINDS[event.actorType], event.ipAddress].filter(Boolean).join(" · ")}
        />
      ),
    },
    {
      key: "what",
      header: "What",
      className: "w-80 whitespace-normal max-xl:w-auto",
      cell: (event) => (
        <TwoLines
          first={actionLabel(event.action)}
          second={<span className="font-mono text-xs whitespace-nowrap">{event.action}</span>}
        />
      ),
    },
    {
      key: "on",
      header: "On",
      className: "whitespace-normal",
      cell: (event) => (
        <TwoLines first={event.targetLabel ?? event.targetId ?? "—"} second={targetLine(event, names)} />
      ),
    },
  ];
}

/** On what and how, for the phone: an organization's own events need no name. */
function phoneDetail(event: AuditEvent, names: Record<string, string>): string {
  const sentence = detailsSentence(event.action, event.details, names);
  const target = event.targetType === "organization" ? null : (event.targetLabel ?? event.targetId);
  return target === null ? capitalize(sentence) : [target, sentence].filter(Boolean).join(" · ");
}

/** The events as a table; on a phone each is a row of three lines. */
export function AuditEvents({
  events,
  names,
  loading,
}: {
  events: readonly AuditEvent[];
  names: Record<string, string>;
  loading?: number;
}) {
  return (
    <DataTable
      label="Audit log"
      columns={columns(names)}
      rows={events}
      rowKey={(event) => event.id}
      loading={loading}
      phone={(event) => (
        <ListRow
          key={event.id}
          wrap
          title={actionLabel(event.action)}
          description={
            <>
              <span className="block">{phoneDetail(event, names)}</span>
              <span className="block">
                {event.actorType === "api_key" ? "API key " : ""}
                {actorName(event.actorLabel)} · <When at={event.createdAt} />
              </span>
            </>
          }
        />
      )}
    />
  );
}
