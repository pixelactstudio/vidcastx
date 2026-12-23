import type { Column } from "#app/components/data-table";
import type { AiUsage } from "#app/features/settings/utils/ai-settings";

import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { formatCount, formatMinutes, formatUsd, usageStageName } from "#app/features/settings/utils/ai-settings";

type Row = AiUsage["byStage"][number];

const tokens = (row: Row) => row.inputTokens + row.outputTokens;

const NUMBER = "text-right";

const COLUMNS: Column<Row>[] = [
  {
    key: "part",
    header: "Part",
    cell: (row) => <span className="text-foreground font-medium">{usageStageName(row.stage)}</span>,
  },
  { key: "runs", header: "Runs", className: NUMBER, cell: (row) => formatCount(row.runs) },
  {
    key: "audio",
    header: "Audio",
    className: NUMBER,
    cell: (row) => (row.audioSeconds > 0 ? formatMinutes(row.audioSeconds) : "–"),
  },
  {
    key: "tokens",
    header: "Tokens",
    className: NUMBER,
    cell: (row) => (tokens(row) > 0 ? formatCount(tokens(row)) : "–"),
  },
  { key: "cost", header: "Estimated cost", className: NUMBER, cell: (row) => formatUsd(row.estimatedCostUsd) },
];

function phoneLine(row: Row): string {
  const work = row.audioSeconds > 0 ? formatMinutes(row.audioSeconds) : `${formatCount(tokens(row))} tokens`;
  return `${formatCount(row.runs)} ${row.runs === 1 ? "run" : "runs"} · ${work} · ${formatUsd(row.estimatedCostUsd)}`;
}

/** What each part of the AI did this month. */
export function UsageTable({ rows }: { rows: readonly Row[] }) {
  return (
    <DataTable
      label="AI usage by part"
      columns={COLUMNS}
      rows={rows}
      rowKey={(row) => row.stage}
      phone={(row) => (
        <ListRow key={row.stage} wrap title={usageStageName(row.stage)} description={phoneLine(row)} />
      )}
    />
  );
}
