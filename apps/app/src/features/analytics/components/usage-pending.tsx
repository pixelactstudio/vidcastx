import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { DataTable } from "#app/components/data-table";
import { Section } from "#app/components/section";
import { TilesPending } from "#app/features/analytics/components/tiles-pending";
import { USAGE_COLUMNS } from "#app/features/analytics/constants/usage-columns";

/** The Usage page while its numbers load: the tiles, the chart and the table in their places. */
export function UsagePending() {
  return (
    <div className="flex flex-col gap-6 md:gap-8">
      <TilesPending className="gap-2 md:gap-3 xl:gap-6" />
      <Section title="Per day">
        <Skeleton className="h-66 w-full rounded-xl" />
        <DataTable
          label="Usage per day"
          columns={USAGE_COLUMNS}
          rows={[]}
          rowKey={() => ""}
          loading={6}
          phone={() => null}
        />
      </Section>
    </div>
  );
}
