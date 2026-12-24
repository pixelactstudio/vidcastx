import { objectStorage } from "@server/lib/object-storage";

import { and, asc, eq, gt, inArray, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { account, invitation, member, organization, session, user } from "@vidcastx/database/schema/auth-schema";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { notificationPreferences } from "@vidcastx/database/schema/notification-schema";
import { transcripts, videoChapters, videoSummaries } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { webhooks } from "@vidcastx/database/schema/webhook-schema";

/** Format of the JSON document, so a reader can tell versions apart. */
export const EXPORT_FORMAT = "vidcastx-export";
export const EXPORT_VERSION = 1;

/** How long the download links inside an export work: the longest a presigned URL may live. */
export const EXPORT_LINK_SECONDS = 7 * 24 * 60 * 60;

/** Videos read per query while writing an export, so memory stays bounded. */
const VIDEO_BATCH = 100;

/** What an export covers. */
export type ExportSubject =
  | { kind: "organization"; orgId: string }
  | { kind: "discovery"; orgId: string; query: string; videoIds: readonly string[] }
  | { kind: "account"; userId: string };

/** Filled in while the document is written. */
export interface ExportStats {
  videoCount: number;
}

async function link(key: string | null): Promise<string | null> {
  return key ? objectStorage().signedGetUrl(key, EXPORT_LINK_SECONDS) : null;
}

/** One `"name":value` member of the top-level object, after the first. */
function entry(name: string, value: unknown): string {
  return `,${JSON.stringify(name)}:${JSON.stringify(value)}`;
}

async function organizationPart(orgId: string) {
  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      createdAt: organization.createdAt,
    })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  return row ?? null;
}

async function membersPart(orgId: string) {
  return db
    .select({ userId: user.id, name: user.name, email: user.email, role: member.role, joinedAt: member.createdAt })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, orgId))
    .orderBy(asc(member.createdAt));
}

async function invitationsPart(orgId: string) {
  return db
    .select({
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .where(eq(invitation.organizationId, orgId))
    .orderBy(asc(invitation.createdAt));
}

async function foldersPart(orgId: string) {
  return db
    .select({
      id: folders.id,
      name: folders.name,
      parentId: folders.parentId,
      description: folders.description,
      visibility: folders.visibility,
      createdAt: folders.createdAt,
    })
    .from(folders)
    .where(eq(folders.orgId, orgId))
    .orderBy(asc(folders.createdAt));
}

async function liveStreamsPart(orgId: string) {
  return db
    .select({
      id: liveStreams.id,
      name: liveStreams.name,
      visibility: liveStreams.visibility,
      mode: liveStreams.mode,
      status: liveStreams.status,
      createdAt: liveStreams.createdAt,
    })
    .from(liveStreams)
    .where(eq(liveStreams.orgId, orgId))
    .orderBy(asc(liveStreams.createdAt));
}

/** Webhook endpoints without their signing secrets. */
async function webhooksPart(orgId: string) {
  return db
    .select({
      id: webhooks.id,
      url: webhooks.url,
      description: webhooks.description,
      events: webhooks.events,
      enabled: webhooks.enabled,
      createdAt: webhooks.createdAt,
    })
    .from(webhooks)
    .where(eq(webhooks.orgId, orgId))
    .orderBy(asc(webhooks.createdAt));
}

/** API keys without their hashes. */
async function apiKeysPart(orgId: string) {
  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      scopes: apiKeys.scopes,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
      expiresAt: apiKeys.expiresAt,
      revokedAt: apiKeys.revokedAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.orgId, orgId))
    .orderBy(asc(apiKeys.createdAt));
}

const videoColumns = {
  id: videos.id,
  title: videos.title,
  description: videos.description,
  externalId: videos.externalId,
  passthrough: videos.passthrough,
  folderId: videos.folderId,
  uploaderId: videos.uploaderId,
  visibility: videos.visibility,
  status: videos.status,
  duration: videos.duration,
  resolution: videos.resolution,
  views: videos.views,
  playbackId: videos.playbackId,
  sourceContentType: videos.sourceContentType,
  originalKey: videos.masterAccessUrl,
  createdAt: videos.createdAt,
  publishedAt: videos.publishedAt,
  deletedAt: videos.deletedAt,
};

type VideoRow = Awaited<ReturnType<typeof videoBatch>>[number];

/** The next batch of an organization's videos after `afterId`, by id. */
async function videoBatch(orgId: string, afterId: string) {
  return db
    .select(videoColumns)
    .from(videos)
    .where(and(eq(videos.orgId, orgId), gt(videos.id, afterId)))
    .orderBy(asc(videos.id))
    .limit(VIDEO_BATCH);
}

/** Every video of the organization, a batch at a time. */
async function* allVideos(orgId: string) {
  let afterId = "";
  for (;;) {
    const batch = await videoBatch(orgId, afterId);
    if (batch.length > 0) yield batch;
    const last = batch.at(-1);
    if (!last || batch.length < VIDEO_BATCH) return;
    afterId = last.id;
  }
}

/** The listed videos of the organization, a batch at a time. */
async function* listedVideos(orgId: string, ids: readonly string[]) {
  for (let start = 0; start < ids.length; start += VIDEO_BATCH) {
    const chunk = ids.slice(start, start + VIDEO_BATCH);
    const batch = await db
      .select(videoColumns)
      .from(videos)
      .where(and(eq(videos.orgId, orgId), inArray(videos.id, chunk)))
      .orderBy(asc(videos.id));
    if (batch.length > 0) yield batch;
  }
}

/** Group rows by their `videoId`. */
function byVideo<T extends { videoId: string }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) grouped.set(row.videoId, [...(grouped.get(row.videoId) ?? []), row]);
  return grouped;
}

/** Transcripts, captions, chapters and summaries of a batch, each read once. */
async function videoDetails(ids: string[]) {
  const [transcriptRows, captionRows, chapterRows, summaryRows] = await Promise.all([
    db
      .select({
        videoId: transcripts.videoId,
        language: transcripts.language,
        isAutoGenerated: transcripts.isAutoGenerated,
        content: transcripts.content,
        segments: transcripts.segments,
      })
      .from(transcripts)
      .where(and(inArray(transcripts.videoId, ids), isNull(transcripts.deletedAt))),
    db
      .select({
        videoId: captionTracks.videoId,
        language: captionTracks.language,
        label: captionTracks.label,
        kind: captionTracks.kind,
        source: captionTracks.source,
        storageKey: captionTracks.storageKey,
      })
      .from(captionTracks)
      .where(inArray(captionTracks.videoId, ids)),
    db
      .select({
        videoId: videoChapters.videoId,
        start: videoChapters.timestamp,
        end: videoChapters.endTimestamp,
        title: videoChapters.title,
        description: videoChapters.description,
      })
      .from(videoChapters)
      .where(inArray(videoChapters.videoId, ids))
      .orderBy(asc(videoChapters.sortOrder), asc(videoChapters.timestamp)),
    db
      .select({
        videoId: videoSummaries.videoId,
        language: videoSummaries.language,
        short: videoSummaries.shortSummary,
        medium: videoSummaries.mediumSummary,
        long: videoSummaries.longSummary,
        keyPoints: videoSummaries.keyPoints,
        topics: videoSummaries.topics,
      })
      .from(videoSummaries)
      .where(inArray(videoSummaries.videoId, ids)),
  ]);
  return {
    transcripts: byVideo(transcriptRows),
    captions: byVideo(captionRows),
    chapters: byVideo(chapterRows),
    summaries: byVideo(summaryRows),
  };
}

type Details = Awaited<ReturnType<typeof videoDetails>>;

/** Drop the `videoId` each detail row carries: it sits under its video already. */
function withoutVideoId<T extends { videoId: string }>(rows: T[] | undefined): Omit<T, "videoId">[] {
  return (rows ?? []).map(({ videoId: _videoId, ...rest }) => rest);
}

async function presentVideo(video: VideoRow, details: Details) {
  const { originalKey, sourceContentType, ...fields } = video;
  const captions = await Promise.all(
    withoutVideoId(details.captions.get(video.id)).map(async ({ storageKey, ...caption }) => ({
      ...caption,
      downloadUrl: await link(storageKey),
    })),
  );
  return {
    ...fields,
    original: originalKey ? { contentType: sourceContentType, downloadUrl: await link(originalKey) } : null,
    transcripts: withoutVideoId(details.transcripts.get(video.id)),
    captions,
    chapters: withoutVideoId(details.chapters.get(video.id)),
    summaries: withoutVideoId(details.summaries.get(video.id)),
  };
}

/** The `"videos":[…]` member, written batch by batch: every video, or only `ids`. */
async function* videosPart(orgId: string, ids: readonly string[] | null, stats: ExportStats) {
  yield `,"videos":[`;
  for await (const batch of ids ? listedVideos(orgId, ids) : allVideos(orgId)) {
    const details = await videoDetails(batch.map((video) => video.id));
    for (const video of batch) {
      yield (stats.videoCount === 0 ? "" : ",") + JSON.stringify(await presentVideo(video, details));
      stats.videoCount += 1;
    }
  }
  yield "]";
}

function header(subject: ExportSubject, now: Date): string {
  const head = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    kind: subject.kind,
    exportedAt: now.toISOString(),
    linksExpireAt: new Date(now.getTime() + EXPORT_LINK_SECONDS * 1000).toISOString(),
  };
  return JSON.stringify(head).slice(0, -1);
}

async function* organizationDocument(orgId: string, stats: ExportStats) {
  yield entry("organization", await organizationPart(orgId));
  yield entry("members", await membersPart(orgId));
  yield entry("invitations", await invitationsPart(orgId));
  yield entry("folders", await foldersPart(orgId));
  yield entry("liveStreams", await liveStreamsPart(orgId));
  yield entry("webhookEndpoints", await webhooksPart(orgId));
  yield entry("apiKeys", await apiKeysPart(orgId));
  yield* videosPart(orgId, null, stats);
}

async function* discoveryDocument(orgId: string, query: string, ids: readonly string[], stats: ExportStats) {
  yield entry("organization", await organizationPart(orgId));
  yield entry("query", query);
  yield* videosPart(orgId, ids, stats);
}

/** One person's own data: their profile, sign-in, sessions, memberships and the videos they uploaded. */
async function* accountDocument(userId: string) {
  const [profile] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  yield entry("user", profile ?? null);
  yield entry(
    "signInMethods",
    await db
      .select({ provider: account.providerId, createdAt: account.createdAt })
      .from(account)
      .where(eq(account.userId, userId)),
  );
  yield entry(
    "sessions",
    await db
      .select({
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(asc(session.createdAt)),
  );
  yield entry(
    "memberships",
    await db
      .select({
        organizationId: organization.id,
        organization: organization.name,
        role: member.role,
        joinedAt: member.createdAt,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, userId)),
  );
  const [preferences] = await db
    .select({
      videoFailed: notificationPreferences.videoFailed,
      videoReady: notificationPreferences.videoReady,
      recordingReady: notificationPreferences.recordingReady,
      memberJoined: notificationPreferences.memberJoined,
      reviewRequests: notificationPreferences.reviewRequests,
      weeklySummary: notificationPreferences.weeklySummary,
    })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  yield entry("notificationPreferences", preferences ?? null);
  yield entry(
    "uploadedVideos",
    await db
      .select({
        id: videos.id,
        organizationId: videos.orgId,
        title: videos.title,
        createdAt: videos.createdAt,
        deletedAt: videos.deletedAt,
      })
      .from(videos)
      .where(eq(videos.uploaderId, userId))
      .orderBy(asc(videos.createdAt)),
  );
}

/**
 * The export as JSON text, piece by piece: a header, then one member per
 * section. Videos are read in batches, so a large organization never sits in
 * memory whole. Secrets (key hashes, signing secrets, stream keys) and storage
 * keys are never written; files are presigned links that last a week.
 */
export async function* exportDocument(subject: ExportSubject, stats: ExportStats, now = new Date()) {
  yield header(subject, now);
  if (subject.kind === "organization") yield* organizationDocument(subject.orgId, stats);
  else if (subject.kind === "discovery")
    yield* discoveryDocument(subject.orgId, subject.query, subject.videoIds, stats);
  else yield* accountDocument(subject.userId);
  yield "}";
}
