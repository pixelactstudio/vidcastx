import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { FigureTile } from "#app/components/figure-tile";
import {
  formatBig,
  formatChange,
  formatCount,
  formatDay,
  formatPerView,
  formatPlayed,
  formatRate,
  formatRateChange,
  formatWatchTime,
} from "#app/features/analytics/utils/analytics-format";

/** Where a count is written short, its tile says it in full. */
const SHORT_FROM = 1_000_000;
/** Past this, watch time is short at every width. */
const SHORT_SECONDS = 100_000 * 3600;

/** The number, with how it changed against the period before, small enough to stay beside it. */
function Figure({ children, change }: { children: ReactNode; change: string | null }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      {children}
      {change === null || change === "0%" ? null : (
        <span className={cn("text-xs font-medium", change.startsWith("-") ? "text-destructive" : "text-success")}>
          {change}
        </span>
      )}
    </span>
  );
}

/** Minutes are room a phone does not have past a hundred hours. */
function WatchTime({ seconds }: { seconds: number }) {
  if (seconds >= SHORT_SECONDS) return formatPlayed(seconds);
  return (
    <>
      <span className="max-md:hidden">{formatPlayed(seconds)}</span>
      <span className="md:hidden">{formatWatchTime(seconds)}</span>
    </>
  );
}

function PerView({ seconds, views }: { seconds: number; views: number }) {
  if (views === 0 || seconds === 0) return "Nothing was played";
  return (
    <>
      {formatPerView(seconds / views)} <span className="max-md:hidden">for each view</span>
      <span className="md:hidden">a view</span>
    </>
  );
}

/** The four figures of the period. */
export function OrganizationFigures({ report }: { report: AnalyticsReport }) {
  const { totals, previousTotals: previous, daily } = report;
  const [first] = daily;
  const last = daily.at(-1);
  const period = first && last ? `${formatDay(first.day)} to ${formatDay(last.day)}` : null;

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
      <FigureTile
        label="Views"
        figure={
          <Figure change={previous && formatChange(totals.views, previous.views)}>{formatBig(totals.views)}</Figure>
        }
        text={totals.views < SHORT_FROM ? period : formatCount(totals.views)}
      />
      <FigureTile
        label="Unique viewers"
        figure={
          <Figure change={previous && formatChange(totals.uniqueViewers, previous.uniqueViewers)}>
            {formatBig(totals.uniqueViewers)}
          </Figure>
        }
        text={
          totals.uniqueViewers < SHORT_FROM
            ? "Counted once a day"
            : `${formatCount(totals.uniqueViewers)}, counted once a day`
        }
      />
      <FigureTile
        label="Watch time"
        figure={
          <Figure change={previous && formatChange(totals.watchSeconds, previous.watchSeconds)}>
            <WatchTime seconds={totals.watchSeconds} />
          </Figure>
        }
        text={<PerView seconds={totals.watchSeconds} views={totals.views} />}
      />
      <FigureTile
        label="Completion"
        figure={
          <Figure
            change={
              previous && previous.views > 0
                ? formatRateChange(totals.completionRate, previous.completionRate)
                : null
            }
          >
            {formatRate(totals.completionRate)}
          </Figure>
        }
        text={`${formatCount(totals.completions)} to the end`}
      />
    </div>
  );
}
