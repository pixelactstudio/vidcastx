import type { OrganizationUsage, UsagePeriod } from "#app/features/analytics/api/usage";
import { FigureTile } from "#app/components/figure-tile";
import {
  formatCount,
  formatCoverage,
  formatExactTime,
  formatGigabyteDays,
  formatWatchTime,
} from "#app/features/analytics/utils/analytics-format";
import { formatBytes } from "#app/lib/format";

const SPAN: Record<UsagePeriod, string> = {
  "this-month": "this month",
  "last-month": "last month",
  "last-90-days": "in 90 days",
  "last-12-months": "in a year",
};

/** A time that loses its minutes on a phone, where a long one does not fit the tile. */
function time(seconds: number) {
  const exact = formatExactTime(seconds);
  const short = formatWatchTime(seconds);
  if (exact === short) return exact;
  return (
    <>
      <span className="max-sm:hidden">{exact}</span>
      <span className="sm:hidden">{short}</span>
    </>
  );
}

/** The four numbers of the period. */
export function UsageFigures({ usage, period }: { usage: OrganizationUsage; period: UsagePeriod }) {
  const { storage, totals } = usage;
  return (
    <div className="grid grid-cols-2 gap-2 md:gap-3 xl:grid-cols-4 xl:gap-6">
      <FigureTile
        label="Storage now"
        figure={storage.bytes === null ? "—" : formatBytes(storage.bytes)}
        text={
          storage.bytes === null ? (
            "Measured every hour"
          ) : (
            <>
              {formatGigabyteDays(totals.storageByteDays)}
              <span className="max-sm:hidden"> {SPAN[period]}</span>
            </>
          )
        }
      />
      <FigureTile
        label="Transcoded"
        figure={time(totals.encodedSeconds)}
        text={
          <>
            Length of <span className="max-sm:hidden">the </span>originals
          </>
        }
      />
      <FigureTile
        label="Played"
        figure={time(totals.deliveredSeconds)}
        text={
          <>
            As <span className="max-sm:hidden">the </span>players reported<span className="max-sm:hidden"> it</span>
          </>
        }
      />
      <FigureTile label="Views" figure={formatCount(totals.views)} text={formatCoverage(usage.from, usage.to)} />
    </div>
  );
}
