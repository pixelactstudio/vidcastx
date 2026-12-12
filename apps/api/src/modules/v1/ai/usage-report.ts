import type { AiLimits } from "@server/ai/config";
import type { UsageMonth, UsageTotals } from "@server/ai/usage";
import { aiConfig, aiPrices, aiServerLimits } from "@server/ai/config";
import { AiOrgSettingsService, effectiveLimits } from "@server/ai/org-settings";
import { formatMonth, limitReached, monthBounds, monthlyUsage, pricesSet } from "@server/ai/usage";

/** Limits as the API shows them: dollars, not cents. */
export function presentLimits(limits: AiLimits) {
  return {
    monthlyMinutes: limits.monthlyMinutes,
    monthlyCostUsd: limits.monthlyCostCents === null ? null : limits.monthlyCostCents / 100,
  };
}

function presentTotals(totals: UsageTotals) {
  return {
    runs: totals.runs,
    audioSeconds: totals.audioSeconds,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    estimatedCostUsd: totals.costMicros / 1_000_000,
  };
}

/** An organization's AI usage in a calendar month, as `GET /v1/ai/usage` and the MCP tool return it (AI-18). */
export async function aiUsageReport(orgId: string, month: UsageMonth) {
  const [usage, settings] = await Promise.all([monthlyUsage(orgId, month), AiOrgSettingsService.get(orgId)]);
  const limits = effectiveLimits(settings, aiServerLimits(aiConfig()));
  const { start, end } = monthBounds(month);
  return {
    month: formatMonth(month),
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    ...presentTotals(usage),
    byStage: usage.byStage.map((row) => ({ stage: row.stage, ...presentTotals(row) })),
    limits: presentLimits(limits),
    limitReached: limitReached(usage, limits),
    priced: pricesSet(aiPrices(aiConfig())),
  };
}
