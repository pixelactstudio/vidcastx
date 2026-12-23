/**
 * Transactional email templates: every email's wording lives in this file.
 * Pure functions: data in, `{ subject, text, html }` out. To change the
 * wording, edit the template functions; to change the look of every email,
 * edit `layout.ts`.
 */

import type { EmailContent, EmailSection } from "./layout";
import type { EmailBranding } from "./settings";
import { render } from "./layout";

function greeting(name: string | null | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? `Hi ${trimmed},` : "Hi,";
}

function plural(count: number, unit: string): string {
  return `${String(count)} ${unit}${count === 1 ? "" : "s"}`;
}

/** "a member", "an admin". */
function withArticle(role: string): string {
  return `${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}`;
}

/** How long a link stays valid, in words ("24 hours", "30 minutes"). */
export function describeDuration(seconds: number): string {
  if (seconds >= 3600 && seconds % 3600 === 0) return plural(seconds / 3600, "hour");
  if (seconds >= 60) return plural(Math.round(seconds / 60), "minute");
  return plural(seconds, "second");
}

/** A date in words, in UTC so every reader sees the same day ("12 January 2027"). */
export function describeDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    date,
  );
}

const NOT_YOU =
  "If you changed it, you can ignore this email. If it was not you, reset your password now and tell the owner of your organization.";

// -----------------------------------------------------------------------------
// Links: verification, password reset, invitation
// -----------------------------------------------------------------------------

export interface VerificationEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  url: string;
  expiresInSeconds: number;
}

export function verificationEmail({ brand, ...input }: VerificationEmailInput): EmailContent {
  return render(brand, `Verify your email for ${brand.productName}`, {
    heading: "Verify your email",
    paragraphs: [
      greeting(input.userName),
      `Confirm your email address to finish creating your ${brand.productName} account.`,
    ],
    action: { label: "Verify email", url: input.url, printLink: true },
    footnote: `This link expires in ${describeDuration(input.expiresInSeconds)}. If you did not create an account, you can ignore this email.`,
  });
}

export interface ResetPasswordEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  url: string;
  expiresInSeconds: number;
}

export function resetPasswordEmail({ brand, ...input }: ResetPasswordEmailInput): EmailContent {
  return render(brand, `Reset your ${brand.productName} password`, {
    heading: "Reset your password",
    paragraphs: [greeting(input.userName), `Someone asked to reset the password of your ${brand.productName} account.`],
    action: { label: "Choose a new password", url: input.url, printLink: true },
    footnote: `This link expires in ${describeDuration(input.expiresInSeconds)}. If it was not you, you can ignore this email and your password stays the same.`,
  });
}

export interface InvitationEmailInput {
  brand: EmailBranding;
  inviterName: string;
  organizationName: string;
  role: string;
  url: string;
  expiresInSeconds: number;
}

export function invitationEmail({ brand, ...input }: InvitationEmailInput): EmailContent {
  return render(brand, `${input.inviterName} invited you to ${input.organizationName} on ${brand.productName}`, {
    heading: `Join ${input.organizationName}`,
    paragraphs: [
      "Hi,",
      `${input.inviterName} invited you to join ${input.organizationName} on ${brand.productName} as ${withArticle(input.role)}.`,
      "Sign in with this email address, or create an account with it, to accept the invitation.",
    ],
    action: { label: "Accept invitation", url: input.url, printLink: true },
    footnote: `This invitation expires in ${describeDuration(input.expiresInSeconds)}. If you were not expecting it, you can ignore this email.`,
  });
}

// -----------------------------------------------------------------------------
// Security notices: sent after a change, so a stolen account does not go unnoticed
// -----------------------------------------------------------------------------

export interface PasswordChangedEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  /** The web app's forgot-password page. */
  resetUrl: string;
  /** Whether the change signed out the account's other sessions (a reset always does). */
  otherSessionsSignedOut?: boolean | undefined;
}

export function passwordChangedEmail({ brand, ...input }: PasswordChangedEmailInput): EmailContent {
  return render(brand, `Your ${brand.productName} password was changed`, {
    heading: "Your password was changed",
    paragraphs: [
      greeting(input.userName),
      input.otherSessionsSignedOut === false
        ? `The password of your ${brand.productName} account was just changed.`
        : `The password of your ${brand.productName} account was just changed, and your other sessions were signed out.`,
      NOT_YOU,
    ],
    action: { label: "Reset your password", url: input.resetUrl, quiet: true },
  });
}

export interface EmailChangedEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  /** The address the account uses from now on; this email goes to the previous one. */
  newEmail: string;
  resetUrl: string;
}

export function emailChangedEmail({ brand, ...input }: EmailChangedEmailInput): EmailContent {
  return render(brand, `The email address of your ${brand.productName} account was changed`, {
    heading: "Your email address was changed",
    paragraphs: [
      greeting(input.userName),
      `Your ${brand.productName} account now signs in with a new address. Emails about the account go there from now on.`,
    ],
    detail: { label: "New address", value: input.newEmail },
    closing: [NOT_YOU],
    action: { label: "Reset your password", url: input.resetUrl, quiet: true },
  });
}

export interface AccountDeletionScheduledEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  /** When the account and its data are erased for good. */
  deleteAt: Date;
}

export function accountDeletionScheduledEmail({ brand, ...input }: AccountDeletionScheduledEmailInput): EmailContent {
  return render(brand, `Your ${brand.productName} account will be deleted`, {
    heading: "Your account is scheduled for deletion",
    paragraphs: [
      greeting(input.userName),
      `Your ${brand.productName} account was deleted and every session was signed out.`,
    ],
    detail: { label: "Its data is erased for good on", value: describeDate(input.deleteAt) },
    footnote: `If you did not ask for this, contact the owner of your organization or the administrator of this ${brand.productName} instance before that date.`,
  });
}

export interface RoleChangedEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  organizationName: string;
  role: string;
  /** Who made the change, when known. */
  changedBy?: string | null | undefined;
  /** The web app, where the new role applies. */
  appUrl: string;
}

export function roleChangedEmail({ brand, ...input }: RoleChangedEmailInput): EmailContent {
  const by = input.changedBy?.trim() ? ` by ${input.changedBy.trim()}` : "";
  return render(brand, `Your role in ${input.organizationName} is now ${input.role}`, {
    heading: `Your role in ${input.organizationName} changed`,
    paragraphs: [
      greeting(input.userName),
      `You were made ${withArticle(input.role)} of ${input.organizationName} on ${brand.productName}${by}.`,
    ],
    action: { label: `Open ${brand.productName}`, url: input.appUrl },
    footnote: "If you think this is a mistake, contact the owner of the organization.",
  });
}

// -----------------------------------------------------------------------------
// Product notifications (CFGO-11): each one says how to turn it off
// -----------------------------------------------------------------------------

interface NotificationInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  /** The account settings page, where every notification can be turned off. */
  preferencesUrl: string;
}

/** The foot of an email that the reader can turn off. */
function notificationFoot(preferencesUrl: string) {
  return { footnote: "You get this email because of your notification settings.", preferencesUrl };
}

export interface VideoOutcomeEmailInput extends NotificationInput {
  videoTitle: string;
  organizationName: string;
  /** The video's page in the web app. */
  videoUrl: string;
  /** Why it failed, as the video shows it; only for a failure. */
  reason?: string | null | undefined;
}

export function videoFailedEmail({ brand, ...input }: VideoOutcomeEmailInput): EmailContent {
  const reason = input.reason?.trim();
  return render(brand, `“${input.videoTitle}” could not be processed`, {
    heading: "Your video could not be processed",
    paragraphs: [greeting(input.userName), `“${input.videoTitle}” in ${input.organizationName} failed to process.`],
    detail: reason ? { label: "Reason", value: reason } : undefined,
    closing: ["Open the video to retry it or upload the file again."],
    action: { label: "Open the video", url: input.videoUrl },
    ...notificationFoot(input.preferencesUrl),
  });
}

export function videoReadyEmail({ brand, ...input }: VideoOutcomeEmailInput): EmailContent {
  return render(brand, `“${input.videoTitle}” is ready`, {
    heading: "Your video is ready",
    paragraphs: [greeting(input.userName), `“${input.videoTitle}” in ${input.organizationName} is ready to play.`],
    action: { label: "Open the video", url: input.videoUrl },
    ...notificationFoot(input.preferencesUrl),
  });
}

export interface RecordingEmailInput extends VideoOutcomeEmailInput {
  streamName: string;
  ready: boolean;
}

export function recordingEmail({ brand, ...input }: RecordingEmailInput): EmailContent {
  const reason = input.reason?.trim();
  return render(
    brand,
    input.ready ? `The recording of ${input.streamName} is ready` : `The recording of ${input.streamName} failed`,
    {
      heading: input.ready ? "Your recording is ready" : "Your recording failed",
      paragraphs: [
        greeting(input.userName),
        input.ready
          ? `The recording of the live stream ${input.streamName} in ${input.organizationName} is ready to play as “${input.videoTitle}”.`
          : `The recording of the live stream ${input.streamName} in ${input.organizationName} could not be saved.`,
      ],
      detail: !input.ready && reason ? { label: "Reason", value: reason } : undefined,
      action: { label: input.ready ? "Open the recording" : "Open the video", url: input.videoUrl },
      ...notificationFoot(input.preferencesUrl),
    },
  );
}

export interface MemberJoinedEmailInput extends NotificationInput {
  memberName: string;
  memberEmail: string;
  organizationName: string;
  role: string;
  /** The members page in the web app. */
  membersUrl: string;
}

export function memberJoinedEmail({ brand, ...input }: MemberJoinedEmailInput): EmailContent {
  return render(brand, `${input.memberName} joined ${input.organizationName}`, {
    heading: `${input.memberName} joined ${input.organizationName}`,
    paragraphs: [
      greeting(input.userName),
      `${input.memberName} (${input.memberEmail}) is now ${withArticle(input.role)} of ${input.organizationName}.`,
    ],
    action: { label: "See the members", url: input.membersUrl },
    ...notificationFoot(input.preferencesUrl),
  });
}

export interface ExportReadyEmailInput {
  brand: EmailBranding;
  userName?: string | null | undefined;
  /** What was exported, such as "your account data" or "Acme's data". */
  subject: string;
  /** Where the download is: the page that lists exports. */
  downloadUrl: string;
  expiresAt: Date;
}

export function exportReadyEmail({ brand, ...input }: ExportReadyEmailInput): EmailContent {
  return render(brand, `The export of ${input.subject} is ready`, {
    heading: "Your export is ready",
    paragraphs: [
      greeting(input.userName),
      `The export of ${input.subject} you asked for is ready to download until ${describeDate(input.expiresAt)}.`,
    ],
    action: { label: "Download the export", url: input.downloadUrl },
    footnote:
      "You get this email because you asked for the export. If it was not you, tell the owner of your organization.",
  });
}

export interface ReviewRequestedEmailInput extends NotificationInput {
  videoTitle: string;
  organizationName: string;
  /** Who asked, when it was a person. */
  requesterName: string | null;
  comment: string | null;
  videoUrl: string;
}

export function reviewRequestedEmail({ brand, ...input }: ReviewRequestedEmailInput): EmailContent {
  const asked = input.requesterName ? `${input.requesterName} asked` : "Someone asked";
  return render(brand, `Review requested: “${input.videoTitle}”`, {
    heading: "A video is waiting for your review",
    paragraphs: [
      greeting(input.userName),
      `${asked} for a review of “${input.videoTitle}” in ${input.organizationName}.`,
    ],
    detail: input.comment ? { label: "Comment", value: input.comment } : undefined,
    action: { label: "Open the video", url: input.videoUrl },
    ...notificationFoot(input.preferencesUrl),
  });
}

export interface WeeklySummaryEmailInput extends NotificationInput {
  organizationName: string;
  /** The first and last day of the week, in UTC. */
  weekStart: Date;
  weekEnd: Date;
  views: number;
  previousViews: number;
  watchSeconds: number;
  previousWatchSeconds: number;
  topVideos: { title: string; url: string; views: number }[];
  newVideos: { title: string; url: string }[];
  /** All the week's new videos; `newVideos` may name only the latest. */
  newVideoCount: number;
  analyticsUrl: string;
}

const NUMBER = new Intl.NumberFormat("en-US");

/** Watch time in hours and minutes ("3 h 20 min"). */
function describeWatchTime(seconds: number): string {
  if (seconds < 60) return plural(seconds, "second");
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${String(minutes)} min` : `${NUMBER.format(hours)} h ${String(minutes % 60)} min`;
}

/** How a figure moved against the week before, in words. */
function describeChange(current: number, previous: number): string {
  if (current === previous) return "the same as the week before";
  if (previous === 0) return "up from none the week before";
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${percent > 0 ? "+" : ""}${NUMBER.format(percent)}% from the week before`;
}

export function weeklySummaryEmail({ brand, ...input }: WeeklySummaryEmailInput): EmailContent {
  const sections: EmailSection[] = [
    {
      title: "This week",
      rows: [
        { label: `Views, ${describeChange(input.views, input.previousViews)}`, value: NUMBER.format(input.views) },
        {
          label: `Watch time, ${describeChange(input.watchSeconds, input.previousWatchSeconds)}`,
          value: describeWatchTime(input.watchSeconds),
        },
        { label: "New videos", value: NUMBER.format(input.newVideoCount) },
      ],
    },
  ];
  if (input.topVideos.length > 0) {
    sections.push({
      title: "Top videos",
      rows: input.topVideos.map((video) => ({
        label: video.title,
        url: video.url,
        value: `${NUMBER.format(video.views)} ${video.views === 1 ? "view" : "views"}`,
      })),
    });
  }
  if (input.newVideos.length > 0) {
    sections.push({
      title: "New videos",
      rows: input.newVideos.map((video) => ({ label: video.title, url: video.url })),
    });
  }
  return render(brand, `Your week in ${input.organizationName}`, {
    heading: `Your week in ${input.organizationName}`,
    paragraphs: [
      greeting(input.userName),
      `Here is what happened from ${describeDate(input.weekStart)} to ${describeDate(input.weekEnd)}.`,
    ],
    sections,
    action: { label: "Open analytics", url: input.analyticsUrl },
    ...notificationFoot(input.preferencesUrl),
  });
}

// -----------------------------------------------------------------------------
// Operations: told to owners and admins
// -----------------------------------------------------------------------------

export interface WebhookNoticeEmailInput {
  brand: EmailBranding;
  organizationName: string;
  endpointUrl: string;
  /** Whether the endpoint was just turned off; otherwise it has started to fail. */
  turnedOff: boolean;
  /** Days of failing after which an endpoint is turned off; 0 never turns it off. */
  autoDisableDays: number;
  /** The endpoint's page in the web app. */
  webhooksUrl: string;
}

export function webhookNoticeEmail({ brand, ...input }: WebhookNoticeEmailInput): EmailContent {
  const { turnedOff, autoDisableDays } = input;
  const heading = turnedOff ? "A webhook endpoint was turned off" : "A webhook endpoint is failing";
  const next =
    autoDisableDays > 0
      ? `If the endpoint keeps failing for ${plural(autoDisableDays, "day")}, it will be turned off.`
      : "Check the delivery log.";
  return render(brand, heading, {
    heading,
    paragraphs: [
      "Hi,",
      turnedOff
        ? `This endpoint was turned off after ${plural(autoDisableDays, "day")} of failing deliveries.`
        : "Deliveries to this endpoint failed after every retry.",
    ],
    detail: { label: "Endpoint", value: input.endpointUrl },
    closing: [
      turnedOff
        ? "Fix the receiver, turn the endpoint back on and resend the failed deliveries."
        : `${brand.productName} keeps sending new events. ${next}`,
    ],
    action: { label: turnedOff ? "Open the endpoint" : "See the deliveries", url: input.webhooksUrl },
    footnote: `You get this email because you are an owner or admin of ${input.organizationName}.`,
  });
}

// -----------------------------------------------------------------------------
// Setup check
// -----------------------------------------------------------------------------

export interface TestEmailInput {
  brand: EmailBranding;
  /** The transport it went through (`smtp`, `resend`, …). */
  provider: string;
}

export function testEmail({ brand, provider }: TestEmailInput): EmailContent {
  return render(brand, `Test email from ${brand.productName}`, {
    heading: "Email works",
    paragraphs: [
      "Hi,",
      `This test email was sent through ${provider}. Verification, password reset and invitation emails take the same way.`,
    ],
    footnote: "Check that it arrived in the inbox and not in spam, and that the sender address and logo look right.",
  });
}
