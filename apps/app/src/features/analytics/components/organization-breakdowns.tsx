import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";

import type { Share } from "#app/components/shares-card";
import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { SharesCard } from "#app/components/shares-card";
import { countryName, deviceLabel, formatBig, formatPlayed } from "#app/features/analytics/utils/analytics-format";

/** How many parts of a long list are open at first. */
const OPEN_PARTS = 5;

function PartsCard({
  title,
  parts,
  heads,
  empty,
  all,
}: {
  title: string;
  parts: Share[];
  heads: { value: string; second?: string };
  empty: string;
  /** What the parts are called on the button that shows the rest. */
  all: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SharesCard
      title={title}
      heads={heads}
      empty={empty}
      shares={open ? parts : parts.slice(0, OPEN_PARTS)}
      footer={
        open || parts.length <= OPEN_PARTS ? null : (
          <Button
            variant="outline"
            className="max-md:w-full pointer-coarse:h-11"
            onClick={() => {
              setOpen(true);
            }}
          >
            Show all {parts.length} {all}
          </Button>
        )
      }
    />
  );
}

function byViews<T extends { views: number }>(rows: readonly T[]): T[] {
  return rows.toSorted((a, b) => b.views - a.views);
}

/** On what, from which sites and, where the server's proxy names them, from which countries people watched. */
export function OrganizationBreakdowns({ report }: { report: AnalyticsReport }) {
  const share = (views: number) => (report.totals.views > 0 ? views / report.totals.views : 0);
  const part = (label: string, views: number, watchSeconds?: number): Share => ({
    label,
    value: formatBig(views),
    phoneValue: formatBig(views, 10_000),
    second: watchSeconds === undefined ? undefined : formatPlayed(watchSeconds),
    share: share(views),
  });
  const empty = `No views in these ${String(report.days)} days`;
  const heads = { value: "Views", second: "Watch time" };

  return (
    // Side by side only from 1280: under it the columns leave no room for a site's name.
    <div className="grid gap-4 lg:gap-6 xl:grid-cols-2">
      <PartsCard
        title="Devices"
        heads={heads}
        empty={empty}
        all="devices"
        parts={byViews(report.devices).map((row) => part(deviceLabel(row.device), row.views, row.watchSeconds))}
      />
      <PartsCard
        title="Referring sites"
        heads={heads}
        empty={empty}
        all="sites"
        parts={byViews(report.referrers).map((row) =>
          part(row.referrer ?? "Direct or unknown", row.views, row.watchSeconds),
        )}
      />
      {/* Only known when the server's proxy names the country, so an empty list says nothing about the viewers. */}
      {report.countries.length > 0 ? (
        <PartsCard
          title="Countries"
          heads={{ value: "Views" }}
          empty={empty}
          all="countries"
          parts={byViews(report.countries).map((row) => part(countryName(row.country), row.views))}
        />
      ) : null}
    </div>
  );
}
