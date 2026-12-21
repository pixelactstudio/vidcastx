import type { LiveStreamLatency } from "@vidcastx/database/schema/live-stream-schema";
import type { EncodingPreset, Mp4Support } from "@vidcastx/database/schema/video-schema";
import type { ExtraCodec } from "@vidcastx/queue/types";
import { aiCapabilities, aiConfig } from "@server/ai/config";
import { env } from "@server/env";
import { liveSettings } from "@server/live/settings";
import { resolveOrgLimits } from "@server/modules/v1/organization-limits/service";
import { playbackSettings } from "@server/modules/v1/playback/settings";
import { sourceRetentionSettings } from "@server/modules/v1/videos/source-retention";
import {
  invalidIpRule,
  isDomainPattern,
  normalizeDomains,
  normalizeIpRules,
} from "@server/modules/v1/viewer-access/rules";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";

type Visibility = "private" | "public";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Where the settings are read: the shared pool, or a transaction the caller is in. */
type Executor = typeof db | Transaction;

export type OrganizationSettingsRow = typeof organizationSettings.$inferSelect;
export type OrganizationSettingsPatch = Partial<Omit<OrganizationSettingsRow, "orgId" | "createdAt" | "updatedAt">>;

/**
 * Days a trashed video is kept before the purge removes it, unless the
 * organization sets its own (`TRASH_RETENTION_DAYS`; 0 keeps it, a legal hold).
 */
export const DEFAULT_TRASH_RETENTION_DAYS = env.TRASH_RETENTION_DAYS;
/** Longest a playback token may live: what `POST /playback-token` accepts. */
export const MAX_PLAYBACK_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
/** Longest trash retention an organization may choose. */
export const MAX_TRASH_RETENTION_DAYS = 365;
/** Longest source retention an organization may choose (100 years; 0 keeps sources for good). */
export const MAX_SOURCE_RETENTION_DAYS = 36_500;

/** The instance's own defaults, which an organization's null settings fall back to. */
export function instanceDefaults() {
  return {
    captionLanguages: aiConfig().captionLanguages ?? [],
    trashRetentionDays: DEFAULT_TRASH_RETENTION_DAYS,
    sourceRetentionDays: sourceRetentionSettings.instanceDays,
    playbackTokenTtlSeconds: playbackSettings.tokenDefaultTtlSeconds,
    liveDvrMaxSeconds: liveSettings.dvrMaxSeconds,
  };
}

/**
 * What a new video, live stream, recording, AI run, purge or playback
 * token of one organization starts from: its settings, with the instance's
 * defaults filled in where it set none, and capped by the instance's limits.
 */
export interface OrgDefaults {
  video: { visibility: Visibility; folderId: string | null };
  ai: {
    enabled: boolean;
    captions: boolean;
    chapters: boolean;
    summary: boolean;
    translation: boolean;
    captionLanguages: string[];
  };
  trashRetentionDays: number;
  playbackTokenTtlSeconds: number;
  /** What new transcodes make (R2 media pipeline); a video's own setting wins. */
  media: {
    mp4Support: Mp4Support;
    /** Null: the transcoder's `TRANSCODE_MAX_HEIGHT`. */
    maxResolution: number | null;
    encodingPreset: EncodingPreset;
    codecs: ExtraCodec[];
    encrypt: boolean;
  };
  live: {
    visibility: Visibility;
    folderId: string | null;
    latency: LiveStreamLatency;
    dvrWindowSeconds: number;
    recordingEnabled: boolean;
    reconnectWindowSeconds: number;
    captions: boolean;
    /** Null: a recording takes its stream's visibility. */
    recordingVisibility: Visibility | null;
  };
  branding: { name: string | null; accentColor: string | null; logoUrl: string | null };
  /** A member's video goes public only once approved (MKT-19). */
  requireReview: boolean;
}

/** The defaults a settings row resolves to. Pure, so the fallbacks and caps are testable without a database. */
export function defaultsFromRow(
  row: OrganizationSettingsRow,
  instance: ReturnType<typeof instanceDefaults> = instanceDefaults(),
): OrgDefaults {
  return {
    video: { visibility: row.defaultVisibility, folderId: row.defaultFolderId },
    ai: {
      enabled: row.aiEnabled,
      captions: row.aiCaptions,
      chapters: row.aiChapters,
      summary: row.aiSummary,
      translation: row.aiTranslation,
      captionLanguages: row.captionLanguages ?? instance.captionLanguages,
    },
    trashRetentionDays: row.trashRetentionDays ?? instance.trashRetentionDays,
    playbackTokenTtlSeconds: row.playbackTokenTtlSeconds ?? instance.playbackTokenTtlSeconds,
    media: {
      mp4Support: row.defaultMp4Support ?? "none",
      maxResolution: row.maxResolution,
      encodingPreset: row.encodingPreset ?? "standard",
      codecs: [...(row.hevcEnabled ? (["hevc"] as const) : []), ...(row.av1Enabled ? (["av1"] as const) : [])],
      encrypt: row.hlsEncryption,
    },
    live: {
      visibility: row.defaultVisibility,
      folderId: row.defaultFolderId,
      latency: row.liveLatency,
      // The instance may have lowered its DVR limit since the organization chose its default.
      dvrWindowSeconds: Math.min(row.liveDvrWindowSeconds, instance.liveDvrMaxSeconds),
      recordingEnabled: row.liveRecordingEnabled,
      reconnectWindowSeconds: row.liveReconnectWindowSeconds,
      captions: row.liveCaptionsEnabled,
      recordingVisibility: row.liveRecordingVisibility,
    },
    branding: { name: row.brandName, accentColor: row.brandAccentColor, logoUrl: row.brandLogoUrl },
    requireReview: row.requireReview,
  };
}

async function findRow(executor: Executor, orgId: string): Promise<OrganizationSettingsRow | undefined> {
  const [row] = await executor
    .select()
    .from(organizationSettings)
    .where(eq(organizationSettings.orgId, orgId))
    .limit(1);
  return row;
}

/**
 * An organization's settings row, created with the column defaults the
 * first time it is asked for, so the defaults live in one place: the schema.
 */
export async function loadOrganizationSettings(orgId: string, executor: Executor = db) {
  const existing = await findRow(executor, orgId);
  if (existing) return existing;
  // Two first reads at once: one inserts, the other finds its row.
  await executor.insert(organizationSettings).values({ orgId }).onConflictDoNothing();
  const created = await findRow(executor, orgId);
  if (!created) throw new Error(`Settings of organization ${orgId} could not be created`);
  return created;
}

/**
 * The one place a create path learns an organization's defaults. Pass the
 * transaction when the caller is in one.
 */
export async function resolveOrgDefaults(orgId: string, executor: Executor = db): Promise<OrgDefaults> {
  const row = await loadOrganizationSettings(orgId, executor);
  return defaultsFromRow(row, await orgInstanceDefaults(orgId, executor));
}

/**
 * The instance's defaults as one organization sees them: its own DVR limit
 * when an instance administrator set one (CFGM-09).
 */
export async function orgInstanceDefaults(orgId: string, executor: Executor = db) {
  const limits = await resolveOrgLimits(orgId, executor);
  return { ...instanceDefaults(), liveDvrMaxSeconds: limits.liveDvrMaxSeconds };
}

/** Whether the signed-in caller has two-factor authentication on; API keys (no user) pass. */
async function callerHasTwoFactor(userId: string | null): Promise<boolean> {
  if (userId === null) return true;
  const [row] = await db.select({ enabled: user.twoFactorEnabled }).from(user).where(eq(user.id, userId)).limit(1);
  return row?.enabled === true;
}

/** Why a settings change is refused, or null when the instance and the organization allow it. */
async function patchError(
  orgId: string,
  patch: OrganizationSettingsPatch,
  caller: { userId: string | null },
): Promise<string | null> {
  // Requiring two-factor authentication would lock out the person turning it on.
  if (patch.requireTwoFactor === true && !(await callerHasTwoFactor(caller.userId))) {
    return "Turn on two-factor authentication for your own account before requiring it";
  }
  if (patch.defaultFolderId) {
    const [folder] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, patch.defaultFolderId), eq(folders.orgId, orgId)))
      .limit(1);
    if (!folder) return "Folder not found";
  }
  if (patch.liveCaptionsEnabled === true && !aiCapabilities(aiConfig()).transcription) {
    return "Live captions need a speech-to-text provider on this server";
  }
  if (patch.brandLogoUrl && !URL.canParse(patch.brandLogoUrl)) return "brandLogoUrl is not a valid URL";
  const badDomain = patch.embedDomains?.find((domain) => !isDomainPattern(domain));
  if (badDomain !== undefined) return `"${badDomain}" is not a host name`;
  for (const list of [patch.ipAllowList, patch.ipDenyList]) {
    const bad = list ? invalidIpRule(list) : null;
    if (bad !== null) return `"${bad}" is not an IP address or CIDR range`;
  }
  const { liveDvrMaxSeconds } = await orgInstanceDefaults(orgId);
  if (patch.liveDvrWindowSeconds !== undefined && patch.liveDvrWindowSeconds > liveDvrMaxSeconds) {
    return liveDvrMaxSeconds === 0
      ? "DVR is turned off on this server: liveDvrWindowSeconds must be 0"
      : `liveDvrWindowSeconds must be at most ${String(liveDvrMaxSeconds)} on this server`;
  }
  return null;
}

/** Distinct tags, in the order given. */
function distinct(languages: string[] | null | undefined): string[] | null | undefined {
  return languages ? [...new Set(languages)] : languages;
}

/** The domain and address lists of a patch as they are stored: trimmed, distinct, domains in lower case. */
function normalizedLists(patch: OrganizationSettingsPatch): OrganizationSettingsPatch {
  const lists: OrganizationSettingsPatch = {};
  if (patch.embedDomains) lists.embedDomains = normalizeDomains(patch.embedDomains);
  if (patch.ipAllowList) lists.ipAllowList = normalizeIpRules(patch.ipAllowList);
  if (patch.ipDenyList) lists.ipDenyList = normalizeIpRules(patch.ipDenyList);
  return lists;
}

export const OrganizationSettingsService = {
  get: loadOrganizationSettings,

  /** Apply a partial change. Fails when the folder is not the organization's or a value is over the instance's limit. */
  async update(orgId: string, patch: OrganizationSettingsPatch, caller: { userId: string | null }) {
    const error = await patchError(orgId, patch, caller);
    if (error) return { ok: false as const, error };
    const current = await loadOrganizationSettings(orgId);
    if (Object.keys(patch).length === 0) return { ok: true as const, settings: current };
    const [row] = await db
      .update(organizationSettings)
      .set({ ...patch, ...normalizedLists(patch), captionLanguages: distinct(patch.captionLanguages) })
      .where(eq(organizationSettings.orgId, orgId))
      .returning();
    if (!row) throw new Error(`Settings of organization ${orgId} vanished during the update`);
    return { ok: true as const, settings: row };
  },
};
