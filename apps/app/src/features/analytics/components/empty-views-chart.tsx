import { AreaChart } from "#app/components/area-chart";

/** Only the baseline of an empty chart is numbered. */
const zeroOnly = (value: number) => (value === 0 ? "0" : "");

interface EmptyViewsChartProps {
  label: string;
  axis: readonly string[];
  days: number;
}

/** A period without views: the plot keeps its lines and dates, with the words across them. */
export function EmptyViewsChart({ label, axis, days }: EmptyViewsChartProps) {
  return (
    <div className="relative">
      <AreaChart label={label} points={[]} ticks={[0, 1, 2, 3, 4]} formatTick={zeroOnly} axis={axis} />
      <p className="text-muted-foreground absolute inset-x-0 top-24 flex justify-center text-sm">
        <span className="bg-background px-3">No views in these {days} days</span>
      </p>
    </div>
  );
}
