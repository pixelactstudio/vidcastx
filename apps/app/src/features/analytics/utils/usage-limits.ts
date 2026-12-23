import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import { formatExactTime } from "#app/features/analytics/utils/analytics-format";
import { formatBytes } from "#app/lib/format";

export interface UsageLimit {
  kind: "storage" | "transcoded" | "live";
  label: string;
  value: string;
  /** From 0 to 1 and beyond. */
  used: number;
}

function limit(kind: UsageLimit["kind"], label: string, used: number, max: number, text: (amount: number) => string) {
  return { kind, label, value: `${text(used)} of ${text(max)}`, used: max > 0 ? used / max : 1 };
}

/** The limits the server's administrator set, with what is used of each. */
export function usageLimits({ quotas, storage }: Pick<OrganizationUsage, "quotas" | "storage">): UsageLimit[] {
  const limits: UsageLimit[] = [];
  if (quotas.storageBytes !== null) {
    limits.push(limit("storage", "Storage", storage.bytes ?? 0, quotas.storageBytes, formatBytes));
  }
  if (quotas.encodedMinutesPerMonth !== null) {
    const max = quotas.encodedMinutesPerMonth * 60;
    limits.push(limit("transcoded", "Transcoded this month", quotas.encodedSecondsThisMonth, max, formatExactTime));
  }
  if (quotas.liveHoursPerMonth !== null) {
    const max = quotas.liveHoursPerMonth * 3600;
    limits.push(limit("live", "Live hours this month", quotas.liveSecondsThisMonth, max, formatExactTime));
  }
  return limits;
}

const REACHED = {
  storage: {
    title: "The storage limit is reached",
    effect: () => "New uploads are refused until something is deleted.",
  },
  transcoded: {
    title: "The transcoding limit of this month is reached",
    effect: (next: string) => `New videos wait in the queue until ${next}.`,
  },
  live: {
    title: "The live hours of this month are used up",
    effect: (next: string) => `No new live session can start until ${next}.`,
  },
} as const;

/** What to say at the top of the page once a limit is reached; `null` while none is. */
export function limitNotice(limits: readonly UsageLimit[], now = new Date()): { title: string; text: string } | null {
  const reached = limits.filter((entry) => entry.used >= 1);
  const [first, ...rest] = reached;
  if (!first) return null;
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const both = rest.length === 1 ? "Both limits are reached" : "All limits are reached";
  const raise = rest.length === 0 ? "the limit" : "the limits";
  return {
    title: rest.length === 0 ? REACHED[first.kind].title : both,
    text: [
      ...reached.map((entry) => REACHED[entry.kind].effect(nextMonth)),
      `The administrator of this server can raise ${raise}.`,
    ].join(" "),
  };
}
