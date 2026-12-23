import { useQuery } from "@tanstack/react-query";
import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Progress } from "@vidcastx/ui/components/progress";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { OrganizationUsage, UsagePeriod } from "#app/features/analytics/api/usage";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { organizationUsageQueryOptions, USAGE_PERIOD_LABELS, USAGE_PERIODS } from "#app/features/analytics/api/usage";
import { UsageChart } from "#app/features/analytics/components/usage-chart";
import {
  formatCount,
  formatDay,
  formatGigabyteDays,
  formatWatchTime,
} from "#app/features/analytics/utils/analytics-format";
import { isoDay } from "#app/features/analytics/utils/usage-chart-data";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { downloadCsv } from "#app/lib/download-csv";
import { formatBytes } from "#app/lib/format";

function periodOf(value: string): UsagePeriod | null {
  return USAGE_PERIODS.find((period) => period === value) ?? null;
}

function storageNow(storage: OrganizationUsage["storage"]): { value: string; hint: string } {
  if (storage.bytes === null || storage.measuredOn === null) {
    return { value: "—", hint: "Measured every hour" };
  }
  return { value: formatBytes(storage.bytes), hint: `Measured ${formatDay(storage.measuredOn)}` };
}

function UsageSummary({ usage }: { usage: OrganizationUsage }) {
  const now = storageNow(usage.storage);
  const peak = usage.totals.peakStorageBytes;
  const tiles = [
    { label: "Storage now", value: now.value, hint: now.hint },
    {
      label: "Storage over the period",
      value: formatGigabyteDays(usage.totals.storageByteDays),
      hint: peak === null ? "Not measured in this period" : `Peak ${formatBytes(peak)}`,
    },
    { label: "Transcoded", value: formatWatchTime(usage.totals.encodedSeconds), hint: "Length of the sources" },
    { label: "Played", value: formatWatchTime(usage.totals.deliveredSeconds), hint: "As players reported it" },
    { label: "Views", value: formatCount(usage.totals.views) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-xl border p-4 shadow-xs">
          <dt className="text-muted-foreground text-sm">{tile.label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{tile.value}</dd>
          {tile.hint ? <dd className="text-muted-foreground text-sm">{tile.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

interface QuotaLine {
  label: string;
  used: number;
  limit: number;
  usedText: string;
  limitText: string;
  over: string;
}

function quotaLines(usage: OrganizationUsage): QuotaLine[] {
  const { quotas, storage } = usage;
  const lines: QuotaLine[] = [];
  if (quotas.storageBytes !== null) {
    const used = storage.bytes ?? 0;
    lines.push({
      label: "Storage",
      used,
      limit: quotas.storageBytes,
      usedText: formatBytes(used),
      limitText: formatBytes(quotas.storageBytes),
      over: "New uploads are refused until something is deleted or the quota is raised.",
    });
  }
  if (quotas.encodedMinutesPerMonth !== null) {
    const limitSeconds = quotas.encodedMinutesPerMonth * 60;
    lines.push({
      label: "Transcoded this month",
      used: quotas.encodedSecondsThisMonth,
      limit: limitSeconds,
      usedText: formatWatchTime(quotas.encodedSecondsThisMonth),
      limitText: formatWatchTime(limitSeconds),
      over: "New videos wait in the queue until the month ends or the quota is raised.",
    });
  }
  if (quotas.liveHoursPerMonth !== null) {
    const limitSeconds = quotas.liveHoursPerMonth * 3600;
    lines.push({
      label: "Live hours this month",
      used: quotas.liveSecondsThisMonth,
      limit: limitSeconds,
      usedText: formatWatchTime(quotas.liveSecondsThisMonth),
      limitText: formatWatchTime(limitSeconds),
      over: "Encoders cannot start a new live session until the month ends or the quota is raised.",
    });
  }
  return lines;
}

/** The quotas an instance administrator set (MKT-20), with what is used of each. */
function UsageQuotas({ usage }: { usage: OrganizationUsage }) {
  const lines = quotaLines(usage);
  if (lines.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quotas</CardTitle>
        <CardDescription>Set by the administrator of this server.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {lines.map((line) => {
          const reached = line.used >= line.limit;
          return (
            <div key={line.label} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{line.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {line.usedText} of {line.limitText}
                </span>
              </div>
              <Progress value={Math.min(100, (line.used / line.limit) * 100)} aria-label={`${line.label} quota`} />
              {reached ? <p className="text-destructive text-sm">Quota reached. {line.over}</p> : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function UsageDays({ daily }: { daily: OrganizationUsage["daily"] }) {
  const used = daily
    .filter((day) => day.storageBytes !== null || day.encodedSeconds > 0 || day.deliveredSeconds > 0 || day.views > 0)
    .toReversed();
  if (used.length === 0) return <p className="text-muted-foreground text-sm">Nothing was used in this period.</p>;
  return (
    <Table aria-label="Usage per day">
      <TableHeader>
        <TableRow>
          <TableHead>Day</TableHead>
          <TableHead className="text-right">Storage</TableHead>
          <TableHead className="text-right">Transcoded</TableHead>
          <TableHead className="text-right">Played</TableHead>
          <TableHead className="text-right">Views</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {used.map((day) => (
          <TableRow key={day.day}>
            <TableCell>{formatDay(day.day)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {day.storageBytes === null ? "—" : formatBytes(day.storageBytes)}
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatWatchTime(day.encodedSeconds)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatWatchTime(day.deliveredSeconds)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCount(day.views)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function exportUsage(usage: OrganizationUsage) {
  downloadCsv(
    `usage-${isoDay(usage.from)}-to-${isoDay(usage.to)}.csv`,
    ["day", "storage_bytes", "transcoded_seconds", "played_seconds", "views"],
    usage.daily.map((day) => [
      isoDay(day.day),
      day.storageBytes ?? "",
      day.encodedSeconds,
      day.deliveredSeconds,
      day.views,
    ]),
  );
}

const DESCRIPTION = "Storage, transcoding and playback of this organization, to plan capacity or bill for it.";

function UsageReport({ period, onPeriodChange }: UsagePageProps) {
  const { id: orgId } = useActiveOrg();
  const usage = useQuery(organizationUsageQueryOptions(orgId, period));
  return (
    <>
      <PageHeader
        title="Usage"
        description={DESCRIPTION}
        actions={
          <>
            <NativeSelect
              id="usage-period"
              aria-label="Period"
              value={period}
              onChange={(event) => {
                const next = periodOf(event.target.value);
                if (next) onPeriodChange(next);
              }}
            >
              {USAGE_PERIODS.map((option) => (
                <NativeSelectOption key={option} value={option}>
                  {USAGE_PERIOD_LABELS[option]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              variant="outline"
              disabled={!usage.data}
              onClick={() => {
                if (usage.data) exportUsage(usage.data);
              }}
            >
              <Download01 />
              Export CSV
            </Button>
          </>
        }
      />
      {usage.isPending ? <Skeleton className="h-64 w-full" /> : null}
      {usage.isError ? (
        <ErrorState
          title="Could not load the usage"
          error={usage.error}
          onRetry={() => {
            void usage.refetch();
          }}
        />
      ) : null}
      {usage.data ? (
        <>
          <UsageSummary usage={usage.data} />
          <UsageChart daily={usage.data.daily} today={isoDay(new Date())} />
          <UsageQuotas usage={usage.data} />
          <Card>
            <CardHeader>
              <CardTitle>Per day</CardTitle>
              <CardDescription>
                {formatDay(usage.data.from)} to {formatDay(usage.data.to)} (UTC). Days with nothing used are left out.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UsageDays daily={usage.data.daily} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </>
  );
}

interface UsagePageProps {
  period: UsagePeriod;
  onPeriodChange: (period: UsagePeriod) => void;
}

/** What the organization uses (MKT-20): storage, transcoded and played time, views. */
export function UsagePage({ period, onPeriodChange }: UsagePageProps) {
  const canManage = useCanManage();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {canManage ? (
        <UsageReport period={period} onPeriodChange={onPeriodChange} />
      ) : (
        <>
          <PageHeader title="Usage" description={DESCRIPTION} />
          <p className="text-muted-foreground text-sm">Only owners and admins can see the usage.</p>
        </>
      )}
    </div>
  );
}
