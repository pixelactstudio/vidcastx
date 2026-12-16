import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { AnalyticsSummary } from "#app/features/analytics/components/analytics-summary";
import { BreakdownList } from "#app/features/analytics/components/breakdown-list";
import { DailyChart } from "#app/features/analytics/components/daily-chart";
import { deviceLabel } from "#app/features/analytics/utils/analytics-format";

/** Totals, the daily chart, devices and referring sites of a report. */
export function AnalyticsReportView({ report }: { report: AnalyticsReport }) {
  return (
    <div className="flex flex-col gap-6">
      <AnalyticsSummary totals={report.totals} />
      <DailyChart daily={report.daily} />
      <div className="grid gap-6 sm:grid-cols-2">
        <BreakdownList
          title="Devices"
          empty="No views yet."
          rows={report.devices.map((row) => ({ ...row, label: deviceLabel(row.device) }))}
        />
        <BreakdownList
          title="Referring sites"
          empty="No views yet."
          rows={report.referrers.map((row) => ({ ...row, label: row.referrer ?? "Direct or unknown" }))}
        />
      </div>
    </div>
  );
}
