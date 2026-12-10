import type { StoredCallToAction, ViewerAccessMode } from "@vidcastx/database/schema/viewer-settings-schema";
import { sessionStanding } from "@server/auth/principal";
import { hashPassword, verifyPassword } from "@server/lib/password-hash";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";
import { findPlaybackAlias } from "@server/modules/v1/playback/service";
import { signPlaybackToken } from "@server/modules/v1/playback/token";

import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { videoViewerSettings } from "@vidcastx/database/schema/viewer-settings-schema";
import { generateId } from "@vidcastx/database/utils/id";

import type { ViewerSettings } from "./settings";
import { invalidIpRule, isDomainPattern, normalizeDomains, normalizeIpRules } from "./rules";
import { invalidateViewerSettings, viewerSettings } from "./settings";

type Row = typeof videoViewerSettings.$inferSelect;

/** A call to action as a client sends it: the API sets the ID of a new one. */
export interface CallToActionInput extends Omit<StoredCallToAction, "id"> {
  id?: string | undefined;
}

/** What `PATCH /v1/videos/:id/viewer-settings` may change. */
export interface ViewerSettingsPatch {
  access?: ViewerAccessMode | undefined;
  password?: string | null | undefined;
  watchPageEnabled?: boolean | null | undefined;
  embedEnabled?: boolean | null | undefined;
  embedDomains?: string[] | null | undefined;
  ipAllowList?: string[] | null | undefined;
  ipDenyList?: string[] | null | undefined;
  callsToAction?: CallToActionInput[] | undefined;
}

/** The video a viewer settings request is about. */
interface VideoRef {
  id: string;
  playbackId: string;
}

/** A video's viewer settings before it has a row: every column's default. */
function emptyRow(videoId: string): Row {
  const now = new Date();
  return {
    videoId,
    access: "token",
    passwordHash: null,
    watchPageEnabled: null,
    embedEnabled: null,
    embedDomains: null,
    ipAllowList: null,
    ipDenyList: null,
    callsToAction: [],
    createdAt: now,
    updatedAt: now,
  };
}

async function findRow(videoId: string): Promise<Row> {
  const [row] = await db.select().from(videoViewerSettings).where(eq(videoViewerSettings.videoId, videoId)).limit(1);
  return row ?? emptyRow(videoId);
}

/** The stored settings as the API returns them: an allowlist, never the password hash. */
function present(row: Row, effective: ViewerSettings | null) {
  return {
    access: row.access,
    hasPassword: row.passwordHash !== null,
    watchPageEnabled: row.watchPageEnabled,
    embedEnabled: row.embedEnabled,
    embedDomains: row.embedDomains,
    ipAllowList: row.ipAllowList,
    ipDenyList: row.ipDenyList,
    callsToAction: row.callsToAction,
    effective: {
      watchPage: effective?.watchPage ?? true,
      embed: effective?.embed ?? true,
      embedDomains: [...(effective?.embedDomains ?? [])],
      ipAllowList: [...(effective?.ipAllowList ?? [])],
      ipDenyList: [...(effective?.ipDenyList ?? [])],
    },
  };
}

export type PresentedViewerSettings = ReturnType<typeof present>;

/** Why a call to action list is refused, or null. */
function callsToActionError(list: readonly CallToActionInput[]): string | null {
  if (list.filter((cta) => cta.placement === "end").length > 1) return "Use at most one end-screen call to action";
  for (const cta of list) {
    if (!URL.canParse(cta.url)) return `"${cta.url}" is not a valid URL`;
    if (cta.placement === "overlay" && cta.startSeconds === null) return "An overlay call to action needs startSeconds";
    if (cta.startSeconds !== null && cta.endSeconds !== null && cta.endSeconds <= cta.startSeconds) {
      return "endSeconds must be after startSeconds";
    }
  }
  return null;
}

/** Why a change is refused, or null when it is valid. */
function patchError(patch: ViewerSettingsPatch, current: Row): string | null {
  const badDomain = patch.embedDomains?.find((domain) => !isDomainPattern(domain));
  if (badDomain !== undefined) return `"${badDomain}" is not a host name`;
  for (const list of [patch.ipAllowList, patch.ipDenyList]) {
    const bad = list ? invalidIpRule(list) : null;
    if (bad !== null) return `"${bad}" is not an IP address or CIDR range`;
  }
  const ctaError = patch.callsToAction ? callsToActionError(patch.callsToAction) : null;
  if (ctaError) return ctaError;
  const access = patch.access ?? current.access;
  const hasPassword = patch.password === undefined ? current.passwordHash !== null : patch.password !== null;
  if (access === "password" && !hasPassword) return "Password access needs a password";
  return null;
}

function storedCallsToAction(list: readonly CallToActionInput[]): StoredCallToAction[] {
  return list.map((cta) => ({
    id: cta.id ?? generateId("cta"),
    placement: cta.placement,
    text: cta.text.trim(),
    buttonLabel: cta.buttonLabel.trim(),
    url: cta.url,
    startSeconds: cta.placement === "end" ? null : cta.startSeconds,
    endSeconds: cta.placement === "end" ? null : cta.endSeconds,
  }));
}

/** The columns a valid patch writes. */
async function columnsOf(patch: ViewerSettingsPatch): Promise<Partial<Row>> {
  const columns: Partial<Row> = {};
  if (patch.access !== undefined) columns.access = patch.access;
  if (patch.password !== undefined) {
    columns.passwordHash = patch.password === null ? null : await hashPassword(patch.password);
  }
  if (patch.watchPageEnabled !== undefined) columns.watchPageEnabled = patch.watchPageEnabled;
  if (patch.embedEnabled !== undefined) columns.embedEnabled = patch.embedEnabled;
  if (patch.embedDomains !== undefined) {
    columns.embedDomains = patch.embedDomains === null ? null : normalizeDomains(patch.embedDomains);
  }
  if (patch.ipAllowList !== undefined) {
    columns.ipAllowList = patch.ipAllowList === null ? null : normalizeIpRules(patch.ipAllowList);
  }
  if (patch.ipDenyList !== undefined) {
    columns.ipDenyList = patch.ipDenyList === null ? null : normalizeIpRules(patch.ipDenyList);
  }
  if (patch.callsToAction !== undefined) columns.callsToAction = storedCallsToAction(patch.callsToAction);
  return columns;
}

/** A token a viewer earned on the watch page, for the organization's default lifetime. */
async function viewerToken(playbackId: string, orgId: string) {
  const { playbackTokenTtlSeconds } = await resolveOrgDefaults(orgId);
  const { token, expiresAt } = await signPlaybackToken(playbackId, playbackTokenTtlSeconds);
  return { token, expiresAt: expiresAt.toISOString() };
}

/**
 * A ready, private, non-trashed video's viewer access, by playback ID. An extra playback ID is
 * private when its own policy is signed, whatever its video's visibility.
 */
async function gatedVideo(playbackId: string) {
  const alias = await findPlaybackAlias(playbackId);
  if (alias?.policy === "public") return null;
  const [video] = await db
    .select({
      orgId: videos.orgId,
      access: videoViewerSettings.access,
      passwordHash: videoViewerSettings.passwordHash,
    })
    .from(videos)
    .innerJoin(videoViewerSettings, eq(videoViewerSettings.videoId, videos.id))
    .where(
      and(
        eq(videos.playbackId, alias?.videoPlaybackId ?? playbackId),
        eq(videos.status, "ready"),
        alias ? undefined : eq(videos.playbackPolicy, "signed"),
        isNull(videos.deletedAt),
      ),
    )
    .limit(1);
  return video ?? null;
}

interface Refusal {
  ok: false;
  code: 403 | 404;
  error: string;
}
type TokenResult = { ok: true; value: { token: string; expiresAt: string } } | Refusal;

export const ViewerAccessService = {
  /** A video's stored viewer settings and what applies to it now. */
  async get(video: VideoRef): Promise<PresentedViewerSettings> {
    return present(await findRow(video.id), await viewerSettings(video.playbackId));
  },

  /** Apply a partial change, creating the row the first time. */
  async update(
    video: VideoRef,
    patch: ViewerSettingsPatch,
  ): Promise<{ ok: true; settings: PresentedViewerSettings } | { ok: false; error: string }> {
    const current = await findRow(video.id);
    const error = patchError(patch, current);
    if (error) return { ok: false, error };
    const columns = await columnsOf(patch);
    if (Object.keys(columns).length > 0) {
      await db
        .insert(videoViewerSettings)
        .values({ ...columns, videoId: video.id })
        .onConflictDoUpdate({ target: videoViewerSettings.videoId, set: columns });
      await invalidateViewerSettings(video.playbackId);
    }
    return { ok: true, settings: present(await findRow(video.id), await viewerSettings(video.playbackId)) };
  },

  /**
   * A playback token for a viewer who typed a private video's password. 404 when the video is not
   * password-protected (or not playable), 403 when the password is wrong.
   */
  async unlockWithPassword(playbackId: string, password: string): Promise<TokenResult> {
    const video = await gatedVideo(playbackId);
    if (video?.access !== "password" || video.passwordHash === null) {
      return { ok: false, code: 404, error: "This video has no password" };
    }
    if (!(await verifyPassword(password, video.passwordHash))) {
      return { ok: false, code: 403, error: "Wrong password" };
    }
    return { ok: true, value: await viewerToken(playbackId, video.orgId) };
  },

  /**
   * A playback token for a signed-in member of a members-only video's organization. 404 when the
   * video is not members-only (or not playable), 403 when the user is not a member.
   */
  async memberToken(playbackId: string, userId: string): Promise<TokenResult> {
    const video = await gatedVideo(playbackId);
    if (video?.access !== "members") return { ok: false, code: 404, error: "This video is not for members only" };
    const standing = await sessionStanding(userId, video.orgId);
    if (!standing.ok) return { ok: false, code: 403, error: "Only members of the organization can watch this video" };
    return { ok: true, value: await viewerToken(playbackId, video.orgId) };
  },
};
