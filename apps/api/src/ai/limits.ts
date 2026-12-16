import type { AiLimits } from "./config";
import type { MonthlyUsage, UsageMonth } from "./usage";
import { aiConfig, aiServerLimits } from "./config";
import { effectiveLimits, loadAiOrgSettings } from "./org-settings";
import { limitReached, monthlyUsage, monthOf } from "./usage";

export interface AiLimitStatus {
  month: UsageMonth;
  limits: AiLimits;
  usage: MonthlyUsage;
  /** The limit this month's usage has reached; null while new runs may start. */
  reached: "minutes" | "cost" | null;
}

/** An organization's AI usage this calendar month (UTC) against the limits in force (AI-18). */
export async function aiLimitStatus(orgId: string, now = new Date()): Promise<AiLimitStatus> {
  const month = monthOf(now);
  const [settings, usage] = await Promise.all([loadAiOrgSettings(orgId), monthlyUsage(orgId, month)]);
  const limits = effectiveLimits(settings, aiServerLimits(aiConfig()));
  return { month, limits, usage, reached: limitReached(usage, limits) };
}

/** True when the organization has used up a monthly AI limit: no new AI run starts until the next month. */
export async function overAiLimit(orgId: string): Promise<boolean> {
  return (await aiLimitStatus(orgId)).reached !== null;
}
