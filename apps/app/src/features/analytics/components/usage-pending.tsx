import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { DataTable } from "#app/components/data-table";
import { Section } from "#app/components/section";
import { USAGE_COLUMNS } from "#app/features/analytics/constants/usage-columns";

/** The Usage page while its numbers load: the tiles, the chart and the table in their places. */
export function UsagePending() {
  return (
    <div className="flex flex-col gap-6 md:gap-8">
      <div aria-hidden className="grid grid-cols-2 gap-2 md:gap-3 xl:grid-cols-4 xl:gap-6">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="border-border flex flex-col gap-3 rounded-xl border p-5">
            <Skeleton className="h-2.5 w-22 max-w-full" />
            <Skeleton className="h-5 w-30 max-w-full" />
            <Skeleton className="h-2.5 w-35 max-w-full" />
          </div>
        ))}
      </div>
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
