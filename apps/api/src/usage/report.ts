import { resolveOrgLimits } from "@server/modules/v1/organization-limits/service";

import { and, asc, desc, eq, gte, isNotNull, isNull, lte, sum } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";

import { utcDay } from "../analytics/collect";
import { liveSecondsInMonth } from "./meter";

/** The longest period one usage report covers, in days. */
export const MAX_USAGE_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A period of whole days (UTC), both ends included. */
export interface UsagePeriod {
  from: string;
  to: string;
}

/** The first day of `now`'s month (UTC). */
export function monthStart(now = new Date()): string {
  return `${utcDay(now).slice(0, 8)}01`;
}

/** Midnight UTC of a `YYYY-MM-DD` day, or null when it is not a real date. */
function dayStart(day: string): number | null {
  if (!DAY_PATTERN.test(day)) return null;
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(time) || utcDay(new Date(time)) !== day ? null : time;
}

/**
 * The period a request asks for: this month so far unless it says otherwise.
 * An error message when a day is not a date, `from` is after `to`, or the
 * period is longer than {@link MAX_USAGE_DAYS}.
 */
export function usagePeriod(
  query: { from?: string; to?: string },
  now = new Date(),
): { ok: true; period: UsagePeriod; days: number } | { ok: false; error: string } {
  const to = query.to ?? utcDay(now);
  const from = query.from ?? (query.to === undefined ? monthStart(now) : `${to.slice(0, 8)}01`);
  const start = dayStart(from);
  const end = dayStart(to);
  if (start === null || end === null) return { ok: false, error: "from and to must be dates, YYYY-MM-DD" };
  if (start > end) return { ok: false, error: "from must not be after to" };
  const days = Math.round((end - start) / DAY_MS) + 1;
  if (days > MAX_USAGE_DAYS) return { ok: false, error: `A report covers at most ${String(MAX_USAGE_DAYS)} days` };
  return { ok: true, period: { from, to }, days };
}

interface DayUsage {
  day: string;
  storageBytes: number | null;
  encodedSeconds: number;
  deliveredSeconds: number;
  views: number;
}

/** Every day of the period, oldest first; a day nothing was recorded on has zeros and no storage. */
function fillDays(period: UsagePeriod, days: number, rows: DayUsage[]): DayUsage[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const start = Date.parse(`${period.from}T00:00:00Z`);
  return Array.from({ length: days }, (_, index) => {
    const day = utcDay(new Date(start + index * DAY_MS));
    return byDay.get(day) ?? { day, storageBytes: null, encodedSeconds: 0, deliveredSeconds: 0, views: 0 };
  });
}

function totalsOf(daily: DayUsage[]) {
  const measured = daily.flatMap((day) => (day.storageBytes === null ? [] : [day.storageBytes]));
  return {
    encodedSeconds: daily.reduce((sum, day) => sum + day.encodedSeconds, 0),
    deliveredSeconds: daily.reduce((sum, day) => sum + day.deliveredSeconds, 0),
    views: daily.reduce((sum, day) => sum + day.views, 0),
    storageByteDays: measured.reduce((sum, bytes) => sum + bytes, 0),
    peakStorageBytes: measured.length > 0 ? Math.max(...measured) : null,
  };
}

/** The organization's latest storage measurement, whatever the period. */
export async function latestStorage(orgId: string) {
  const [row] = await db
    .select({ day: organizationUsageDaily.day, storageBytes: organizationUsageDaily.storageBytes })
    .from(organizationUsageDaily)
    .where(and(eq(organizationUsageDaily.orgId, orgId), isNotNull(organizationUsageDaily.storageBytes)))
    .orderBy(desc(organizationUsageDaily.day))
    .limit(1);
  return { bytes: row?.storageBytes ?? null, measuredOn: row?.day ?? null };
}

/** Seconds of video an organization had transcoded this calendar month (UTC). */
export async function encodedSecondsThisMonth(orgId: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ seconds: sum(organizationUsageDaily.encodedSeconds).mapWith(Number) })
    .from(organizationUsageDaily)
    .where(and(eq(organizationUsageDaily.orgId, orgId), gte(organizationUsageDaily.day, monthStart(now))));
  return row?.seconds ?? 0;
}

/** Seconds an organization streamed live this calendar month (UTC): ended sessions and the ones still live. */
export async function liveSecondsThisMonth(orgId: string, now = new Date()): Promise<number> {
  const [[ended], open] = await Promise.all([
    db
      .select({ seconds: sum(organizationUsageDaily.liveSeconds).mapWith(Number) })
      .from(organizationUsageDaily)
      .where(and(eq(organizationUsageDaily.orgId, orgId), gte(organizationUsageDaily.day, monthStart(now)))),
    db
      .select({ startedAt: liveSessions.startedAt })
      .from(liveSessions)
      .where(and(eq(liveSessions.orgId, orgId), isNull(liveSessions.endedAt))),
  ]);
  return open.reduce((total, session) => total + liveSecondsInMonth(session.startedAt, now), ended?.seconds ?? 0);
}

/** The organization's quotas (null: none) and this month's transcoded time, which the encoding quota counts. */
async function quotasOf(orgId: string) {
  const [limits, encodedThisMonth, liveThisMonth] = await Promise.all([
    resolveOrgLimits(orgId),
    encodedSecondsThisMonth(orgId),
    liveSecondsThisMonth(orgId),
  ]);
  return {
    storageBytes: limits.maxStorageBytes > 0 ? limits.maxStorageBytes : null,
    encodedMinutesPerMonth: limits.maxEncodedMinutesPerMonth > 0 ? limits.maxEncodedMinutesPerMonth : null,
    encodedSecondsThisMonth: encodedThisMonth,
    liveHoursPerMonth: limits.maxLiveHoursPerMonth > 0 ? limits.maxLiveHoursPerMonth : null,
    liveSecondsThisMonth: liveThisMonth,
  };
}

/**
 * What an organization used over a period (MKT-20): transcoded time,
 * delivered time and views per day, storage as measured each day, and the
 * totals a bill is made from (storage in byte-days), and its quotas.
 */
export async function organizationUsage(orgId: string, period: UsagePeriod, days: number) {
  const [rows, storage, quotas] = await Promise.all([
    db
      .select({
        day: organizationUsageDaily.day,
        storageBytes: organizationUsageDaily.storageBytes,
        encodedSeconds: organizationUsageDaily.encodedSeconds,
        deliveredSeconds: organizationUsageDaily.deliveredSeconds,
        views: organizationUsageDaily.views,
      })
      .from(organizationUsageDaily)
      .where(
        and(
          eq(organizationUsageDaily.orgId, orgId),
          gte(organizationUsageDaily.day, period.from),
          lte(organizationUsageDaily.day, period.to),
        ),
      )
      .orderBy(asc(organizationUsageDaily.day)),
    latestStorage(orgId),
    quotasOf(orgId),
  ]);
  const daily = fillDays(period, days, rows);
  return { ...period, storage, quotas, totals: totalsOf(daily), daily };
}

/** Whether an organization exists, deleted or not: an administrator can read a deleted one's usage. */
export async function organizationExists(orgId: string): Promise<boolean> {
  const [row] = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).limit(1);
  return row !== undefined;
}
