import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { BarListCard } from "#app/features/analytics/components/bar-list-card";
import { countryName, deviceLabel, formatCount, formatRate } from "#app/features/analytics/utils/analytics-format";

/** Where, on what and from which countries people watched. */
export function BreakdownCards({
  report,
  sitesTitle,
  sitesDescription,
}: {
  report: Pick<AnalyticsReport, "referrers" | "devices" | "countries">;
  sitesTitle: string;
  sitesDescription?: string;
}) {
  const deviceViews = report.devices.reduce((sum, row) => sum + row.views, 0);
  return (
    <>
      <BarListCard
        title={sitesTitle}
        description={sitesDescription}
        empty="No views yet."
        rows={report.referrers.map((row) => ({
          label: row.referrer ?? "Direct or unknown",
          value: row.views,
          text: formatCount(row.views),
          mono: row.referrer !== null,
        }))}
      />
      {/* Only known when the server's proxy names the country, so an empty list says nothing about the viewers. */}
      {report.countries.length > 0 ? (
        <BarListCard
          title="Countries"
          empty="No views yet."
          rows={report.countries.map((row) => ({
            label: countryName(row.country),
            value: row.views,
            text: formatCount(row.views),
          }))}
        />
      ) : null}
      <BarListCard
        title="Devices"
        empty="No views yet."
        rows={report.devices.map((row) => ({
          label: deviceLabel(row.device),
          value: row.views,
          text: formatRate(deviceViews > 0 ? row.views / deviceViews : 0),
        }))}
      />
    </>
  );
}
