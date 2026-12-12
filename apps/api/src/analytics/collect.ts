import { createHash } from "node:crypto";
import type { ANALYTICS_DEVICES } from "@vidcastx/database/schema/analytics-schema";

import { redis } from "@vidcastx/redis";

export type AnalyticsDevice = (typeof ANALYTICS_DEVICES)[number];

/** What a report adds up: the columns of `video_analytics_daily`. */
export type AnalyticsMetric = "views" | "uniqueViewers" | "watchSeconds" | "completions";

/** Where reports wait until the flush job adds them to Postgres. */
export const PENDING_KEY = "analytics:pending";

/** At most this many seconds count from one report; the player sends one every 15. */
export const MAX_REPORT_SECONDS = 60;

/** A viewer keeps reporting watch time this long after their last report or view. */
const WATCHING_SECONDS = 30 * 60;
/** A unique viewer is kept a little over a day, so the day boundary is covered. */
const UNIQUE_SECONDS = 2 * 24 * 60 * 60;

/** Host names a referrer may have: lowercase letters, digits, dots and hyphens. */
const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;

/** The kind of device a user agent belongs to. Bots and empty agents are `other`. */
export function deviceOf(userAgent: string): AnalyticsDevice {
  const agent = userAgent.toLowerCase();
  if (agent === "" || /bot|crawler|spider|headless/.test(agent)) return "other";
  if (/smart-?tv|smarttv|appletv|crkey|roku|tizen|webos|hbbtv|aftb|aftt|aftm|bravia|\btv\b/.test(agent)) return "tv";
  if (/ipad|tablet|kindle|silk|playbook/.test(agent) || (agent.includes("android") && !agent.includes("mobile"))) {
    return "tablet";
  }
  if (/mobi|iphone|ipod|android|windows phone/.test(agent)) return "mobile";
  return "desktop";
}

/** A referrer host as reported, lowercased; empty for none or anything that is not a host name. */
export function cleanReferrer(referrer: string | undefined): string {
  const host = referrer?.trim().toLowerCase().replace(/\.$/, "") ?? "";
  return HOST_PATTERN.test(host) ? host : "";
}

/** The UTC day of a moment, as `YYYY-MM-DD`. */
export function utcDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

function viewerTag(viewerId: string): string {
  return createHash("sha256").update(viewerId).digest("base64url").slice(0, 22);
}

/** One buffered counter: which metric of which video, day, device and referrer. */
export interface PendingField {
  metric: AnalyticsMetric;
  playbackId: string;
  day: string;
  device: AnalyticsDevice;
  referrer: string;
}

export function pendingField(field: PendingField): string {
  return [field.metric, field.playbackId, field.day, field.device, field.referrer].join("|");
}

/** The parts of a buffered counter's name, or null for one this version does not know. */
export function parsePendingField(name: string): PendingField | null {
  const [metric, playbackId, day, device, referrer = ""] = name.split("|");
  if (metric !== "views" && metric !== "uniqueViewers" && metric !== "watchSeconds" && metric !== "completions") {
    return null;
  }
  if (!playbackId || !day || !isDevice(device)) return null;
  return { metric, playbackId, day, device, referrer };
}

function isDevice(value: string | undefined): value is AnalyticsDevice {
  return value === "desktop" || value === "mobile" || value === "tablet" || value === "tv" || value === "other";
}

/** Where a report came from: the browser, and the site it was on or came from. */
export interface ReportSource {
  userAgent: string;
  referrer?: string | undefined;
}

function watchingKey(playbackId: string, viewerId: string): string {
  return `analytics:watching:${playbackId}:${viewerTag(viewerId)}`;
}

/**
 * Adds a counted view (MKT-01): one view, and one unique viewer the first
 * time this viewer is seen on the video that day. The viewer may now report
 * watch time.
 */
export async function recordViewAnalytics(
  playbackId: string,
  viewerId: string,
  source: ReportSource,
  now = new Date(),
): Promise<void> {
  const day = utcDay(now);
  const base = { playbackId, day, device: deviceOf(source.userAgent), referrer: cleanReferrer(source.referrer) };
  const tag = viewerTag(viewerId);
  const firstToday = await redis.set(`analytics:unique:${playbackId}:${day}:${tag}`, "1", "EX", UNIQUE_SECONDS, "NX");
  const pipeline = redis
    .multi()
    .hincrby(PENDING_KEY, pendingField({ metric: "views", ...base }), 1)
    .set(watchingKey(playbackId, viewerId), "1", "EX", WATCHING_SECONDS);
  if (firstToday !== null) pipeline.hincrby(PENDING_KEY, pendingField({ metric: "uniqueViewers", ...base }), 1);
  await pipeline.exec();
}

/** A watch-time report from a player. */
export interface WatchReport {
  viewerId: string;
  seconds: number;
  ended?: boolean | undefined;
}

/**
 * Adds played seconds, and a completion once per viewer and view window,
 * for a viewer whose view was counted lately (or who reported lately): a
 * script that never counted a view adds nothing. Returns whether it counted.
 */
export async function recordWatchAnalytics(
  playbackId: string,
  report: WatchReport,
  source: ReportSource,
  completionWindowSeconds: number,
  now = new Date(),
): Promise<boolean> {
  const watching = watchingKey(playbackId, report.viewerId);
  // Refreshing the key is how a long watch keeps counting; a stranger's key does not exist.
  if ((await redis.expire(watching, WATCHING_SECONDS)) === 0) return false;

  const base = {
    playbackId,
    day: utcDay(now),
    device: deviceOf(source.userAgent),
    referrer: cleanReferrer(source.referrer),
  };
  const seconds = Math.min(MAX_REPORT_SECONDS, Math.max(0, Math.round(report.seconds)));
  const pipeline = redis.multi();
  if (seconds > 0) pipeline.hincrby(PENDING_KEY, pendingField({ metric: "watchSeconds", ...base }), seconds);
  if (report.ended === true) {
    const done = `analytics:completed:${playbackId}:${viewerTag(report.viewerId)}`;
    if ((await redis.set(done, "1", "EX", completionWindowSeconds, "NX")) !== null) {
      pipeline.hincrby(PENDING_KEY, pendingField({ metric: "completions", ...base }), 1);
    }
  }
  await pipeline.exec();
  return true;
}
