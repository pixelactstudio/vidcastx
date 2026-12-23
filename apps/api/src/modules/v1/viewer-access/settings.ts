import type { StoredCallToAction, ViewerAccessMode } from "@vidcastx/database/schema/viewer-settings-schema";
import { env } from "@server/env";
import { loadOrganizationSettings } from "@server/modules/v1/organization-settings/service";
import { findPlaybackAlias } from "@server/modules/v1/playback/service";
import { z } from "zod";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import {
  CALL_TO_ACTION_PLACEMENTS,
  VIEWER_ACCESS_MODES,
  videoViewerSettings,
} from "@vidcastx/database/schema/viewer-settings-schema";
import { redis } from "@vidcastx/redis";

import type { PlaybackRestrictions } from "./rules";

/**
 * Lifetime of a cached part of a playback ID's viewer settings. A change made through the API
 * deletes its entry at once; this bounds how long a missed invalidation could last.
 */
const VIEWER_SETTINGS_TTL_SECONDS = 60;

const CallToActionSchema = z.object({
  id: z.string(),
  placement: z.enum(CALL_TO_ACTION_PLACEMENTS),
  text: z.string(),
  buttonLabel: z.string(),
  url: z.string(),
  startSeconds: z.number().nullable(),
  endSeconds: z.number().nullable(),
});

/** What a playback ID's own row says: whose it is, and its video's settings (null for a stream or no row). */
const OwnPartSchema = z.object({
  orgId: z.string(),
  video: z
    .object({
      access: z.enum(VIEWER_ACCESS_MODES),
      watchPageEnabled: z.boolean().nullable(),
      embedEnabled: z.boolean().nullable(),
      embedDomains: z.array(z.string()).nullable(),
      ipAllowList: z.array(z.string()).nullable(),
      ipDenyList: z.array(z.string()).nullable(),
      callsToAction: z.array(CallToActionSchema),
    })
    .nullable(),
});
type OwnPart = z.infer<typeof OwnPartSchema>;

const OrgPartSchema = z.object({
  watchPageEnabled: z.boolean(),
  embedEnabled: z.boolean(),
  showViewCount: z.boolean(),
  embedDomains: z.array(z.string()).nullable(),
  ipAllowList: z.array(z.string()).nullable(),
  ipDenyList: z.array(z.string()).nullable(),
  brandName: z.string().nullable(),
  brandLogoUrl: z.string().nullable(),
  brandAccentColor: z.string().nullable(),
  brandPlayerColor: z.string().nullable(),
});
type OrgPart = z.infer<typeof OrgPartSchema>;

/** The organization's look on the watch page, the embed, oEmbed and the player. */
export interface ViewerBranding {
  name: string | null;
  logoUrl: string | null;
  accentColor: string | null;
  /** The player's controls colour: the player colour, else the accent colour. */
  playerColor: string | null;
}

/** Everything about a playback ID's viewers, with the organization's settings filled in. */
export interface ViewerSettings extends PlaybackRestrictions {
  orgId: string;
  /** Who may get a token besides a developer's server (private videos; `token` for streams). */
  access: ViewerAccessMode;
  watchPage: boolean;
  embed: boolean;
  /** The organization shows view counts on its public pages. */
  showViewCount: boolean;
  callsToAction: StoredCallToAction[];
  branding: ViewerBranding;
}

function ownKey(playbackId: string): string {
  return `viewer:own:${playbackId}`;
}

function orgKey(orgId: string): string {
  return `viewer:org:${orgId}`;
}

async function loadOwnPart(playbackId: string): Promise<OwnPart | null> {
  const [video] = await db
    .select({
      orgId: videos.orgId,
      access: videoViewerSettings.access,
      watchPageEnabled: videoViewerSettings.watchPageEnabled,
      embedEnabled: videoViewerSettings.embedEnabled,
      embedDomains: videoViewerSettings.embedDomains,
      ipAllowList: videoViewerSettings.ipAllowList,
      ipDenyList: videoViewerSettings.ipDenyList,
      callsToAction: videoViewerSettings.callsToAction,
    })
    .from(videos)
    .leftJoin(videoViewerSettings, eq(videoViewerSettings.videoId, videos.id))
    .where(and(eq(videos.playbackId, playbackId), isNull(videos.deletedAt)))
    .limit(1);
  if (video) {
    const { orgId, access, callsToAction, ...rest } = video;
    return { orgId, video: access === null ? null : { access, callsToAction: callsToAction ?? [], ...rest } };
  }
  const [stream] = await db
    .select({ orgId: liveStreams.orgId })
    .from(liveStreams)
    .where(eq(liveStreams.playbackId, playbackId))
    .limit(1);
  return stream ? { orgId: stream.orgId, video: null } : null;
}

async function loadOrgPart(orgId: string): Promise<OrgPart> {
  const row = await loadOrganizationSettings(orgId);
  return {
    watchPageEnabled: row.watchPageEnabled,
    embedEnabled: row.embedEnabled,
    showViewCount: row.showViewCount,
    embedDomains: row.embedDomains,
    ipAllowList: row.ipAllowList,
    ipDenyList: row.ipDenyList,
    brandName: row.brandName,
    brandLogoUrl: row.brandLogoUrl,
    brandAccentColor: row.brandAccentColor,
    brandPlayerColor: row.brandPlayerColor,
  };
}

/**
 * A cached value of `schema` under `key`, else `load`'s, written back with the short lifetime. A
 * missing row (null) is not cached: a video restored from the trash gets its restrictions at once.
 */
async function cached<T>(key: string, schema: z.ZodType<T>, load: () => Promise<T>): Promise<T> {
  const raw = await redis.get(key);
  if (raw) {
    const value: unknown = JSON.parse(raw);
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
    console.warn(`[viewer-access] Ignoring a cached value of an unexpected shape at ${key}`, parsed.error);
  }
  const value = await load();
  if (value !== null) await redis.set(key, JSON.stringify(value), "EX", VIEWER_SETTINGS_TTL_SECONDS);
  return value;
}

function brandingOf(org: OrgPart): ViewerBranding {
  return {
    name: org.brandName,
    logoUrl: org.brandLogoUrl,
    accentColor: org.brandAccentColor,
    playerColor: org.brandPlayerColor ?? org.brandAccentColor,
  };
}

/** The organization's look (cached), for pages that show more than one video, such as a playlist. */
export async function organizationBranding(orgId: string): Promise<ViewerBranding> {
  return brandingOf(await cached(orgKey(orgId), OrgPartSchema, async () => loadOrgPart(orgId)));
}

/** The organization's settings fill in what the video leaves null. Pure, for the tests. */
export function resolveViewerSettings(own: OwnPart, org: OrgPart): ViewerSettings {
  const video = own.video;
  return {
    orgId: own.orgId,
    access: video?.access ?? "token",
    watchPage: video?.watchPageEnabled ?? org.watchPageEnabled,
    embed: video?.embedEnabled ?? org.embedEnabled,
    embedDomains: video?.embedDomains ?? org.embedDomains ?? [],
    ipAllowList: video?.ipAllowList ?? org.ipAllowList ?? [],
    ipDenyList: video?.ipDenyList ?? org.ipDenyList ?? [],
    showViewCount: org.showViewCount,
    callsToAction: video?.callsToAction ?? [],
    branding: brandingOf(org),
  };
}

/**
 * The viewer settings of the video or live stream behind `playbackId` (cached), or null when it
 * names neither. Trashed videos have none. An extra playback ID has its video's settings, cached
 * under the video's own ID so a change reaches every ID of the video at once.
 */
export async function viewerSettings(playbackId: string): Promise<ViewerSettings | null> {
  const ownId = (await findPlaybackAlias(playbackId))?.videoPlaybackId ?? playbackId;
  const own = await cached(ownKey(ownId), OwnPartSchema.nullable(), async () => loadOwnPart(ownId));
  if (!own) return null;
  const org = await cached(orgKey(own.orgId), OrgPartSchema, async () => loadOrgPart(own.orgId));
  return resolveViewerSettings(own, org);
}

/** Forget a playback ID's cached settings: its video's viewer settings changed. */
export async function invalidateViewerSettings(playbackId: string): Promise<void> {
  await redis.del(ownKey(playbackId));
}

/** Forget an organization's cached settings: its pages, restrictions or branding changed. */
export async function invalidateOrganizationViewerSettings(orgId: string): Promise<void> {
  await redis.del(orgKey(orgId));
}

function hostOf(url: string | undefined): string | null {
  return url && URL.canParse(url) ? new URL(url).hostname.toLowerCase() : null;
}

/**
 * This install's own host names: the web app (its watch page and embed play from there), the API
 * and the CDN. Requests from them always pass the embed domain check. Every value may be missing
 * when env validation is skipped (the OpenAPI export).
 */
export function ownHosts(values: {
  APP_URL?: string | undefined;
  API_PUBLIC_URL?: string | undefined;
  PLAYBACK_CDN_URL?: string | undefined;
  TRUSTED_ORIGINS?: readonly string[] | undefined;
}): string[] {
  const urls = [values.APP_URL, values.API_PUBLIC_URL, values.PLAYBACK_CDN_URL, ...(values.TRUSTED_ORIGINS ?? [])];
  return [...new Set(urls.map((url) => hostOf(url)).filter((host) => host !== null))];
}

export const OWN_HOSTS: readonly string[] = ownHosts(env);
