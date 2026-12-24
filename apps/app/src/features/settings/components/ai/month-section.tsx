import { useId } from "react";
import { useQuery } from "@tanstack/react-query";

import type { AiUsage } from "#app/features/settings/utils/ai-settings";
import { Notice } from "#app/components/notice";
import { UsageBar } from "#app/components/usage-bar";
import { useActiveOrg } from "#app/features/organizations";
import { aiUsageQueryOptions } from "#app/features/settings/api/ai-settings";
import { UsageTable } from "#app/features/settings/components/ai/usage-table";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { formatCount, formatMinutes, formatUsd } from "#app/features/settings/utils/ai-settings";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

/** The share of a limit used, or null without one; a limit of nothing is used up. */
function shareOf(used: number, limit: number | null): number | null {
  if (limit === null) return null;
  return limit === 0 ? 1 : used / limit;
}

function Month({ usage, canEdit }: { usage: AiUsage; canEdit: boolean }) {
  const heading = useId();
  const { limits, priced } = usage;
  // Runs keep the cost they had, so prices taken away since leave amounts above zero.
  const unpriced = !priced.stt && !priced.llm && !priced.embeddings && usage.estimatedCostUsd === 0;
  const minutes = usage.audioSeconds / 60;
  const spoken = formatMinutes(usage.audioSeconds);
  const cost = formatUsd(usage.estimatedCostUsd);
  return (
    <section aria-labelledby={heading} className="border-border flex flex-col gap-4 border-b pb-8">
      <div className="flex flex-col gap-1">
        <h2 id={heading} className="text-foreground text-base font-semibold">
          {MONTH.format(new Date(usage.periodStart))}
        </h2>
        <p className="text-muted-foreground text-sm">
          Counted in UTC.{" "}
          {unpriced
            ? "No prices are set on this server, so every cost shows as $0.00."
            : "Costs are estimates from the prices set on this server."}
        </p>
      </div>
      {usage.limitReached ? (
        <Notice kind="error" title="The monthly limit is reached">
          New AI runs are refused until {DAY.format(new Date(usage.periodEnd))}.{" "}
          {canEdit ? "Raise the limit below to go on sooner." : "An owner or admin can raise the limit."}
        </Notice>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 md:gap-12">
        <UsageBar
          label="Audio transcribed"
          value={
            limits.monthlyMinutes === null
              ? `${spoken}, no limit`
              : `${spoken} of ${formatCount(limits.monthlyMinutes)} min`
          }
          used={shareOf(minutes, limits.monthlyMinutes)}
        />
        <UsageBar
          label="Estimated cost"
          value={
            limits.monthlyCostUsd === null ? `${cost}, no limit` : `${cost} of ${formatUsd(limits.monthlyCostUsd)}`
          }
          used={shareOf(usage.estimatedCostUsd, limits.monthlyCostUsd)}
        />
      </div>
      {usage.byStage.length === 0 ? (
        <p className="text-muted-foreground text-sm">No AI runs this month.</p>
      ) : (
        <>
          <UsageTable rows={usage.byStage} />
          <p className="text-muted-foreground text-xs tabular-nums">
            {formatCount(usage.runs)} {usage.runs === 1 ? "run" : "runs"}. {formatCount(usage.inputTokens)} tokens read
            and {formatCount(usage.outputTokens)} written.
          </p>
        </>
      )}
    </section>
  );
}

/** This month's minutes and money against the limits, part by part. */
export function MonthSection({ canEdit }: { canEdit: boolean }) {
  const { id: orgId } = useActiveOrg();
  const usage = useQuery(aiUsageQueryOptions(orgId));
  if (usage.isPending) return <RowsSkeleton />;
  if (usage.isLoadingError) {
    return (
      <LoadError
        title="This month's usage could not be loaded"
        error={usage.error}
        onRetry={() => {
          void usage.refetch();
        }}
      />
    );
  }
  return <Month usage={usage.data} canEdit={canEdit} />;
}
