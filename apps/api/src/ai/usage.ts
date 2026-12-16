import { and, eq, gte, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiUsage } from "@vidcastx/database/schema/ai-schema";

import type { AiLimits, AiPrices } from "./config";
import type { AiStage, StageMeter } from "./stages";

/** What one stage run spent (AI-18). A provider that reports only a total counts it all as input. */
export interface StageUsage {
  audioSeconds: number;
  inputTokens: number;
  outputTokens: number;
}

/** The usage a stage's meters add up to: `tokensUsed` is the total, `outputTokens` the part the model wrote. */
export function usageOf(meters: {
  tokensUsed: number | null;
  outputTokens: number | null;
  audioSeconds: number | null;
}): StageUsage {
  const total = Math.max(0, meters.tokensUsed ?? 0);
  const output = Math.min(total, Math.max(0, meters.outputTokens ?? 0));
  return {
    audioSeconds: Math.max(0, Math.ceil(meters.audioSeconds ?? 0)),
    inputTokens: total - output,
    outputTokens: output,
  };
}

export function hasUsage(usage: StageUsage): boolean {
  return usage.audioSeconds > 0 || usage.inputTokens > 0 || usage.outputTokens > 0;
}

/** Millionths of a US dollar per unit of `price` dollars per million: the price itself, per token. */
function perToken(tokens: number, pricePerMillion: number | null): number {
  return tokens * (pricePerMillion ?? 0);
}

/**
 * Estimated cost of one stage run in millionths of a US dollar, from the
 * configured unit prices; a part with no price counts as free.
 */
export function costMicros(meter: StageMeter, usage: StageUsage, prices: AiPrices): number {
  switch (meter) {
    case "stt": {
      return Math.round((usage.audioSeconds / 60) * (prices.sttPerMinute ?? 0) * 1_000_000);
    }
    case "llm": {
      return Math.round(
        perToken(usage.inputTokens, prices.llmInputPerMillionTokens) +
          perToken(usage.outputTokens, prices.llmOutputPerMillionTokens),
      );
    }
    case "embeddings": {
      return Math.round(perToken(usage.inputTokens + usage.outputTokens, prices.embeddingsPerMillionTokens));
    }
  }
}

/** Whether a price is set for every meter the server uses, so the estimate covers all of it. */
export function pricesSet(prices: AiPrices): Record<StageMeter, boolean> {
  return {
    stt: prices.sttPerMinute !== null,
    llm: prices.llmInputPerMillionTokens !== null || prices.llmOutputPerMillionTokens !== null,
    embeddings: prices.embeddingsPerMillionTokens !== null,
  };
}

export interface UsageEntry {
  orgId: string;
  videoId: string | null;
  stage: AiStage;
  provider: string;
  model: string | null;
  usage: StageUsage;
  costMicros: number;
}

/** Add a stage run to the organization's usage ledger. */
export async function recordUsage(entry: UsageEntry): Promise<void> {
  await db.insert(aiUsage).values({
    orgId: entry.orgId,
    videoId: entry.videoId,
    stage: entry.stage,
    provider: entry.provider,
    model: entry.model,
    audioSeconds: entry.usage.audioSeconds,
    inputTokens: entry.usage.inputTokens,
    outputTokens: entry.usage.outputTokens,
    costMicros: entry.costMicros,
  });
}

/** A calendar month in UTC, `2026-12`. */
export interface UsageMonth {
  year: number;
  /** 1 to 12. */
  month: number;
}

export function monthOf(date: Date): UsageMonth {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** `2026-12`, or null when `value` is not a month. */
export function parseMonth(value: string): UsageMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(match[1]), month };
}

export function formatMonth({ year, month }: UsageMonth): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** The first instant of the month and of the next one. */
export function monthBounds({ year, month }: UsageMonth): { start: Date; end: Date } {
  return { start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 1)) };
}

export interface UsageTotals {
  runs: number;
  audioSeconds: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
}

export interface MonthlyUsage extends UsageTotals {
  byStage: (UsageTotals & { stage: string })[];
}

const totals = {
  runs: sql<number>`count(*)::int`,
  audioSeconds: sql<number>`coalesce(sum(${aiUsage.audioSeconds}), 0)::bigint`.mapWith(Number),
  inputTokens: sql<number>`coalesce(sum(${aiUsage.inputTokens}), 0)::bigint`.mapWith(Number),
  outputTokens: sql<number>`coalesce(sum(${aiUsage.outputTokens}), 0)::bigint`.mapWith(Number),
  costMicros: sql<number>`coalesce(sum(${aiUsage.costMicros}), 0)::bigint`.mapWith(Number),
};

/** What an organization's AI spent in a calendar month, in total and by stage. */
export async function monthlyUsage(orgId: string, month: UsageMonth): Promise<MonthlyUsage> {
  const { start, end } = monthBounds(month);
  const inMonth = and(eq(aiUsage.orgId, orgId), gte(aiUsage.createdAt, start), lt(aiUsage.createdAt, end));
  const rows = await db
    .select({ stage: aiUsage.stage, ...totals })
    .from(aiUsage)
    .where(inMonth)
    .groupBy(aiUsage.stage)
    .orderBy(aiUsage.stage);
  const sum = (key: keyof UsageTotals) => rows.reduce((total, row) => total + row[key], 0);
  return {
    runs: sum("runs"),
    audioSeconds: sum("audioSeconds"),
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    costMicros: sum("costMicros"),
    byStage: rows,
  };
}

/** Which limit a month's usage has reached, or null while it is under both. */
export function limitReached(usage: UsageTotals, limits: AiLimits): "minutes" | "cost" | null {
  if (limits.monthlyMinutes !== null && usage.audioSeconds >= limits.monthlyMinutes * 60) return "minutes";
  if (limits.monthlyCostCents !== null && usage.costMicros >= limits.monthlyCostCents * 10_000) return "cost";
  return null;
}
