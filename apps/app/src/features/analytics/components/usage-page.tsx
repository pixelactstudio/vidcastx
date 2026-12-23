import { useQuery } from "@tanstack/react-query";
import { Download01, Lock01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { OrganizationUsage, UsagePeriod } from "#app/features/analytics/api/usage";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { Notice } from "#app/components/notice";
import { PageHeader } from "#app/components/page-header";
import { organizationUsageQueryOptions, USAGE_PERIOD_LABELS, USAGE_PERIODS } from "#app/features/analytics/api/usage";
import { UsageFigures } from "#app/features/analytics/components/usage-figures";
import { UsageLimits } from "#app/features/analytics/components/usage-limits";
import { UsagePending } from "#app/features/analytics/components/usage-pending";
import { UsagePerDay } from "#app/features/analytics/components/usage-per-day";
import { isoDay } from "#app/features/analytics/utils/usage-chart-data";
import { limitNotice, usageLimits } from "#app/features/analytics/utils/usage-limits";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { downloadCsv } from "#app/lib/download-csv";

/** What the address of the page holds: the period, and where in the days the table is. */
export interface UsageSearch {
  period: UsagePeriod;
  page: number;
  size: number;
}

interface UsagePageProps {
  search: UsageSearch;
  onSearchChange: (search: UsageSearch) => void;
}

function periodOf(value: string): UsagePeriod | null {
  return USAGE_PERIODS.find((period) => period === value) ?? null;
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

function Description() {
  return (
    <>
      <span className="max-md:hidden">
        Storage, transcoding and playback, to plan ahead or to bill for it. Days are counted in UTC.
      </span>
      <span className="md:hidden">Storage, transcoding and playback, by UTC day.</span>
    </>
  );
}

function UsageBody({ usage, search, onSearchChange }: UsagePageProps & { usage: OrganizationUsage }) {
  const limits = usageLimits(usage);
  const notice = limitNotice(limits);
  return (
    <>
      {notice ? (
        <Notice kind="error" title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}
      <UsageFigures usage={usage} period={search.period} />
      <UsageLimits limits={limits} />
      <UsagePerDay
        usage={usage}
        page={search.page}
        size={search.size}
        onPageChange={(page, size) => {
          onSearchChange({ period: search.period, page, size });
        }}
      />
    </>
  );
}

function UsageReport({ search, onSearchChange }: UsagePageProps) {
  const { id: orgId } = useActiveOrg();
  const usage = useQuery(organizationUsageQueryOptions(orgId, search.period));

  function body() {
    if (usage.data) return <UsageBody usage={usage.data} search={search} onSearchChange={onSearchChange} />;
    if (!usage.isError) return <UsagePending />;
    return (
      <ErrorState
        title="The usage could not be loaded"
        error={usage.error}
        note="Nothing is lost: it is counted all the time."
        onRetry={() => {
          void usage.refetch();
        }}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Usage"
        description={<Description />}
        actions={
          <>
            <NativeSelect
              className="max-md:[&_select]:h-11 max-md:[&_select]:text-base"
              aria-label="Period"
              value={search.period}
              onChange={(event) => {
                const period = periodOf(event.target.value);
                if (period) onSearchChange({ period, page: 1, size: search.size });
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
      {body()}
    </>
  );
}

/** What the organization uses (MKT-20): storage, transcoded and played time, views. */
export function UsagePage(props: UsagePageProps) {
  const canManage = useCanManage();
  return (
    <div className="flex w-full flex-col gap-6 md:gap-8">
      {canManage ? (
        <UsageReport {...props} />
      ) : (
        <>
          <PageHeader title="Usage" description={<Description />} />
          <EmptyState
            icon={Lock01}
            title="Owners and admins only"
            description="Ask an owner or admin if you need these numbers."
          />
        </>
      )}
    </div>
  );
}
