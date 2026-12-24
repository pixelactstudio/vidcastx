import type { Column } from "#app/components/data-table";
import type { SystemStatus } from "#app/features/settings/api/system-status";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { queueLabel } from "#app/features/settings/utils/system-status";

interface Queue {
  name: string;
  counts: SystemStatus["queues"][string];
  /** Where its workers connect from, for instance administrators. */
  hosts: string[];
}

function count(queue: Queue, read: (counts: NonNullable<Queue["counts"]>) => number) {
  return queue.counts ? read(queue.counts).toLocaleString("en-US") : "—";
}

const COLUMNS: readonly Column<Queue>[] = [
  { key: "queue", header: "Queue", cell: (queue) => queueLabel(queue.name) },
  {
    key: "workers",
    header: "Workers",
    className: "text-right",
    cell: (queue) => (
      <>
        {count(queue, (counts) => counts.workers)}
        {queue.hosts.length > 0 ? (
          <span className="text-muted-foreground block font-mono text-xs">{queue.hosts.join(", ")}</span>
        ) : null}
      </>
    ),
  },
  {
    key: "waiting",
    header: "Waiting",
    className: "text-right",
    cell: (queue) => count(queue, (counts) => counts.waiting + counts.delayed),
  },
  { key: "running", header: "Running", className: "text-right", cell: (queue) => count(queue, (c) => c.active) },
  { key: "failed", header: "Failed", className: "text-right", cell: (queue) => count(queue, (c) => c.failed) },
];

/** `1 worker · 3 waiting · 1 running · 2 failed`. */
function line({ counts }: Queue): string {
  if (!counts) return "Could not be read";
  return [
    `${String(counts.workers)} ${counts.workers === 1 ? "worker" : "workers"}`,
    `${String(counts.waiting + counts.delayed)} waiting`,
    `${String(counts.active)} running`,
    ...(counts.failed > 0 ? [`${String(counts.failed)} failed`] : []),
  ].join(" · ");
}

/** The queues' table before the server answered. */
export function QueuesPending() {
  return (
    <Section title="Queues">
      <DataTable label="Queues" columns={COLUMNS} rows={[]} rowKey={() => ""} loading={6} phone={() => null} />
    </Section>
  );
}

/** The job queues: what waits, what runs, and who takes the jobs. */
export function QueuesSection({ status }: { status: SystemStatus }) {
  const queues = Object.entries(status.queues).map(([name, counts]) => ({
    name,
    counts,
    hosts: status.details?.workers[name] ?? [],
  }));
  const unreadable = queues.every((queue) => queue.counts === null);
  return (
    <Section
      title="Queues"
      description={unreadable ? undefined : "Jobs that wait, and the workers connected to take them."}
    >
      {unreadable ? (
        <p className="text-muted-foreground text-sm">The queues cannot be read while Redis does not answer.</p>
      ) : (
        <DataTable
          label="Queues"
          columns={COLUMNS}
          rows={queues}
          rowKey={(queue) => queue.name}
          phone={(queue) => <ListRow key={queue.name} wrap title={queueLabel(queue.name)} description={line(queue)} />}
        />
      )}
    </Section>
  );
}
