import { utcDay } from "@server/analytics/collect";
import { organizationAnalytics } from "@server/analytics/report";
import { emailSettings } from "@server/email/mailer";

import { weeklySummaryEmail } from "@vidcastx/auth/email";
import { and, asc, count, desc, eq, gt, gte, isNull, lt, notExists, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { notificationPreferences, weeklySummaryRuns } from "@vidcastx/database/schema/notification-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { appUrl, PREFERENCES_PATH, sendNotification } from "./notify";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Organizations read per query. */
const BATCH = 50;
/** Videos named in each list. */
const LISTED = 5;

/** The last full week before `now`, Monday to Sunday (UTC). */
function lastWeek(now: Date): { start: Date; end: Date; next: Date } {
  const today = Date.parse(utcDay(now));
  const next = new Date(today - ((now.getUTCDay() + 6) % 7) * DAY_MS);
  return { start: new Date(next.getTime() - 7 * DAY_MS), end: new Date(next.getTime() - 1), next };
}

/** The next organizations, by id, with a subscriber and no summary for the week yet. */
async function dueOrganizations(weekStart: string, after: string) {
  return db
    .selectDistinct({ id: organization.id, name: organization.name })
    .from(notificationPreferences)
    .innerJoin(member, eq(member.userId, notificationPreferences.userId))
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(notificationPreferences.weeklySummary, true),
        isNull(user.deletedAt),
        isNull(organization.deletedAt),
        gt(organization.id, after),
        notExists(
          db
            .select({ one: sql`1` })
            .from(weeklySummaryRuns)
            .where(and(eq(weeklySummaryRuns.orgId, organization.id), eq(weeklySummaryRuns.weekStart, weekStart))),
        ),
      ),
    )
    .orderBy(asc(organization.id))
    .limit(BATCH);
}

/**
 * The members who asked for the summary. It names videos from every folder,
 * so someone limited to some folders gets none (as with the analytics page).
 */
async function subscribers(orgId: string) {
  return db
    .select({ name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(notificationPreferences, eq(notificationPreferences.userId, user.id))
    .where(
      and(
        eq(member.organizationId, orgId),
        eq(notificationPreferences.weeklySummary, true),
        isNull(user.deletedAt),
        or(eq(member.folderRestricted, false), sql`${member.role} ~ '(owner|admin)'`),
      ),
    );
}

async function newVideosOf(orgId: string, from: Date, before: Date) {
  const where = and(
    eq(videos.orgId, orgId),
    eq(videos.status, "ready"),
    isNull(videos.deletedAt),
    gte(videos.createdAt, from),
    lt(videos.createdAt, before),
  );
  const [total] = await db.select({ count: count() }).from(videos).where(where);
  const latest = await db
    .select({ id: videos.id, title: videos.title })
    .from(videos)
    .where(where)
    .orderBy(desc(videos.createdAt))
    .limit(LISTED);
  return { count: total?.count ?? 0, latest };
}

function videoUrl(videoId: string): string {
  return appUrl(`/videos/${encodeURIComponent(videoId)}`);
}

/** The week's figures, or null when there is nothing to report. */
async function summaryOf(orgId: string, week: ReturnType<typeof lastWeek>) {
  const [report, added] = await Promise.all([
    organizationAnalytics(orgId, 7, week.end),
    newVideosOf(orgId, week.start, week.next),
  ]);
  const { views, watchSeconds } = report.totals;
  if (views === 0 && watchSeconds === 0 && added.count === 0) return null;
  return {
    weekStart: week.start,
    weekEnd: week.end,
    views,
    previousViews: report.previousTotals?.views ?? 0,
    watchSeconds,
    previousWatchSeconds: report.previousTotals?.watchSeconds ?? 0,
    topVideos: report.topVideos
      .filter((video) => video.views > 0)
      .slice(0, LISTED)
      .map((video) => ({ title: video.title, url: videoUrl(video.videoId), views: video.views })),
    newVideos: added.latest.map((video) => ({ title: video.title, url: videoUrl(video.id) })),
    newVideoCount: added.count,
  };
}

/** Handle one organization's week; returns how many emails were queued. */
async function sendSummary(org: { id: string; name: string }, week: ReturnType<typeof lastWeek>): Promise<number> {
  const summary = await summaryOf(org.id, week);
  const recipients = summary ? await subscribers(org.id) : [];
  // Claimed before anything is queued: a crash loses emails, it never repeats them.
  const claimed = await db
    .insert(weeklySummaryRuns)
    .values({ orgId: org.id, weekStart: utcDay(week.start) })
    .onConflictDoNothing()
    .returning({ orgId: weeklySummaryRuns.orgId });
  if (!summary || claimed.length === 0) return 0;
  const results = await Promise.allSettled(
    recipients.map(async (recipient) =>
      sendNotification({
        to: recipient.email,
        ...weeklySummaryEmail({
          ...summary,
          brand: emailSettings.branding,
          userName: recipient.name,
          organizationName: org.name,
          analyticsUrl: appUrl("/analytics"),
          preferencesUrl: appUrl(PREFERENCES_PATH),
        }),
      }),
    ),
  );
  for (const result of results) {
    if (result.status === "rejected") {
      console.error(`[notifications] Could not queue the weekly summary of ${org.id}`, result.reason);
    }
  }
  return results.filter((result) => result.status === "fulfilled").length;
}

/**
 * Email last week's summary of every organization that has not had it, to its
 * members who asked for it. Once per organization and week; an organization
 * that fails is logged and tried again on the next pass. Returns the emails queued.
 */
export async function sendWeeklySummaries(now: Date): Promise<number> {
  const week = lastWeek(now);
  let sent = 0;
  let after = "";
  for (;;) {
    const due = await dueOrganizations(utcDay(week.start), after);
    if (due.length === 0) return sent;
    for (const org of due) {
      try {
        sent += await sendSummary(org, week);
      } catch (error) {
        console.error(`[notifications] Could not build the weekly summary of ${org.id}`, error);
      }
      after = org.id;
    }
  }
}
