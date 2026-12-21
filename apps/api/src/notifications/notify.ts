import type { MailSender } from "@vidcastx/auth/email";
import { webAppOrigin } from "@server/auth/app-origin";
import { emailSettings } from "@server/email/mailer";
import { queuedMailSender } from "@server/email/sender";
import { env } from "@server/env";
import { tryCatch } from "@server/utils/try-catch";

import {
  memberJoinedEmail,
  recordingEmail,
  reviewRequestedEmail,
  videoFailedEmail,
  videoReadyEmail,
} from "@vidcastx/auth/email";
import { and, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { NotificationKind } from "./preferences";
import { wantingNotification } from "./preferences";

/** Where notifications go: the email queue, which retries delivery. Tests swap it. */
let sender: MailSender = queuedMailSender();

/** Test seam: capture notifications instead of queuing them. */
export function setNotificationSender(next: MailSender): void {
  sender = next;
}

/** A page of the web app, for a link in an email. */
export function appUrl(path: string): string {
  return `${webAppOrigin(env)}${path}`;
}

export const PREFERENCES_PATH = "/settings/account#notifications";

/** Queue one notification. */
export async function sendNotification(message: Parameters<MailSender["send"]>[0]): Promise<void> {
  await sender.send(message);
}

interface Recipient {
  id: string;
  name: string;
  email: string;
}

async function activeUser(userId: string | null): Promise<Recipient | null> {
  if (userId === null) return null;
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.id, userId), isNull(user.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** A notification is a side effect: a failure to queue it is logged, never passed to the caller. */
async function bestEffort(label: string, task: () => Promise<void>): Promise<void> {
  const [, error] = await tryCatch(task());
  if (error) console.error(`[notifications] Could not send ${label}`, error);
}

/** The video, its organization's name and, for a live recording, the stream it came from. */
async function videoContext(videoId: string) {
  const [row] = await db
    .select({
      id: videos.id,
      title: videos.title,
      status: videos.status,
      errorReason: videos.errorReason,
      uploaderId: videos.uploaderId,
      readyNotifyUserIds: videos.readyNotifyUserIds,
      deletedAt: videos.deletedAt,
      organizationName: organization.name,
    })
    .from(videos)
    .innerJoin(organization, eq(organization.id, videos.orgId))
    .where(eq(videos.id, videoId))
    .limit(1);
  if (!row) return null;
  const [stream] = await db
    .select({ name: liveStreams.name, createdBy: liveStreams.createdBy })
    .from(liveSessions)
    .innerJoin(liveStreams, eq(liveStreams.id, liveSessions.liveStreamId))
    .where(eq(liveSessions.recordingVideoId, videoId))
    .limit(1);
  return { ...row, stream: stream ?? null };
}

function outcomeEmail(outcome: "ready" | "failed", input: Parameters<typeof videoReadyEmail>[0]) {
  return outcome === "ready" ? videoReadyEmail(input) : videoFailedEmail(input);
}

/** Which preference decides an email about a video. */
function kindFor(isRecording: boolean, outcome: "ready" | "failed") {
  if (isRecording) return "recordingReady" as const;
  return outcome === "ready" ? ("videoReady" as const) : ("videoFailed" as const);
}

/**
 * Email the person a processed video concerns (CFGO-11): its uploader when
 * it failed (or, if they asked, when it is ready), or the creator of the live
 * stream whose recording it is. Uploads made with an API key have no person
 * to tell. Their preferences decide, and anyone who asked about this one
 * video hears when it is ready; nothing is sent for a trashed video.
 */
export async function notifyVideoOutcome(videoId: string, outcome: "ready" | "failed"): Promise<void> {
  await bestEffort(`the ${outcome} notification of ${videoId}`, async () => {
    const video = await videoContext(videoId);
    if (!video || video.deletedAt !== null) return;
    const concerned = video.stream ? video.stream.createdBy : video.uploaderId;
    const kind = kindFor(video.stream !== null, outcome);
    const wanting = await wantingNotification(concerned === null ? [] : [concerned], kind);
    // Whoever asked for an email about this one video gets it whatever their preferences say.
    if (outcome === "ready") for (const id of video.readyNotifyUserIds) wanting.add(id);
    const found = await Promise.all([...wanting].map(async (id) => activeUser(id)));
    const recipients = found.filter((recipient) => recipient !== null);

    const common = {
      brand: emailSettings.branding,
      videoTitle: video.title,
      organizationName: video.organizationName,
      videoUrl: appUrl(`/videos/${encodeURIComponent(video.id)}`),
      preferencesUrl: appUrl(PREFERENCES_PATH),
      reason: outcome === "failed" ? video.errorReason : null,
    };
    await Promise.all(
      recipients.map(async (recipient) => {
        const input = { ...common, userName: recipient.name };
        const content = video.stream
          ? recordingEmail({ ...input, streamName: video.stream.name, ready: outcome === "ready" })
          : outcomeEmail(outcome, input);
        await sender.send({ to: recipient.email, ...content });
      }),
    );
    // They asked about this upload, not about every later file of the video.
    if (outcome === "ready" && video.readyNotifyUserIds.length > 0) {
      await db.update(videos).set({ readyNotifyUserIds: [] }).where(eq(videos.id, videoId));
    }
  });
}

/** Better Auth keeps several roles as one comma-separated string. */
function roles(raw: string): string[] {
  return raw.split(",").map((role) => role.trim());
}

/** The member's highest role, as people read it. */
function roleLabel(raw: string): string {
  const held = roles(raw);
  return ["owner", "admin", "member"].find((role) => held.includes(role)) ?? raw;
}

/** The owners and admins of an organization who have `kind` on, except whoever caused the email. */
async function managersToTell(orgId: string, except: string | null, kind: NotificationKind): Promise<Recipient[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), isNull(user.deletedAt)));
  const managers = rows.filter((row) => {
    const held = roles(row.role);
    return row.id !== except && (held.includes("owner") || held.includes("admin"));
  });
  const wanting = await wantingNotification(
    managers.map((row) => row.id),
    kind,
  );
  return managers.filter((row) => wanting.has(row.id));
}

/** Email an organization's owners and admins that a video waits for their review (MKT-19). */
export async function notifyReviewRequested(
  videoId: string,
  requesterId: string | null,
  comment: string | undefined,
): Promise<void> {
  await bestEffort(`the review request of ${videoId}`, async () => {
    const [video] = await db
      .select({ orgId: videos.orgId, title: videos.title, organizationName: organization.name })
      .from(videos)
      .innerJoin(organization, eq(organization.id, videos.orgId))
      .where(eq(videos.id, videoId))
      .limit(1);
    if (!video) return;
    const requester = await activeUser(requesterId);
    const recipients = await managersToTell(video.orgId, requesterId, "reviewRequests");
    await Promise.all(
      recipients.map(async (recipient) =>
        sender.send({
          to: recipient.email,
          ...reviewRequestedEmail({
            brand: emailSettings.branding,
            userName: recipient.name,
            videoTitle: video.title,
            organizationName: video.organizationName,
            requesterName: requester?.name ?? null,
            comment: comment?.trim() ?? null,
            videoUrl: appUrl(`/videos/${encodeURIComponent(videoId)}`),
            preferencesUrl: appUrl(PREFERENCES_PATH),
          }),
        }),
      ),
    );
  });
}

/** Email an organization's owners and admins that someone joined it (CFGO-11). */
export async function notifyMemberJoined(orgId: string, newUserId: string): Promise<void> {
  await bestEffort(`the member-joined notification of ${newUserId} in ${orgId}`, async () => {
    const [joined] = await db
      .select({ name: user.name, email: user.email, role: member.role, organizationName: organization.name })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(and(eq(member.organizationId, orgId), eq(member.userId, newUserId)))
      .limit(1);
    if (!joined) return;
    const recipients = await managersToTell(orgId, newUserId, "memberJoined");
    await Promise.all(
      recipients.map(async (recipient) =>
        sender.send({
          to: recipient.email,
          ...memberJoinedEmail({
            brand: emailSettings.branding,
            userName: recipient.name,
            memberName: joined.name,
            memberEmail: joined.email,
            organizationName: joined.organizationName,
            role: roleLabel(joined.role),
            membersUrl: appUrl("/members"),
            preferencesUrl: appUrl(PREFERENCES_PATH),
          }),
        }),
      ),
    );
  });
}
