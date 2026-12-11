import type { PublicLiveSession, PublicLiveStream, PublicSimulcastTarget } from "@server/live/presenter";
import type { PublicStaticRendition } from "@server/modules/v1/media/presenter";
import type { PublicUpload } from "@server/modules/v1/uploads/presenter";
import type { PublicVideo } from "@server/modules/v1/videos/presenter";
import type { CaptionSource } from "@vidcastx/database/schema/caption-schema";

/** The caption track a `video.captions.ready` event is about. */
export interface CaptionTrackEvent {
  /** BCP 47 language tag, e.g. `en`. */
  language: string;
  label: string;
  source: CaptionSource;
}

/** The review step a `video.review.updated` event is about (MKT-19). */
export interface ReviewEvent {
  action: "requested" | "approved" | "changes_requested" | "comment";
  comment: string | null;
  /** The user who acted; null for an API key. */
  actorId: string | null;
}

/** An identified viewer's progress, as `video.viewer.completed` carries it (MKT-27). */
export interface ViewerProgressEvent {
  viewerId: string;
  position: number;
  watchedSeconds: number;
  completedAt: string;
}

/** A viewer's abuse report, as `abuse_report.created` carries it (MKT-36). */
export interface AbuseReportEvent {
  id: string;
  videoId: string;
  reason: string;
  details: string | null;
  createdAt: string;
}

/**
 * Every event Vidcastx sends, mapped to its `data`. Video, upload and live
 * stream events carry the same public shapes the API returns.
 */
export interface WebhookEventData {
  /** A video was created (as a draft, before its file is uploaded). */
  "video.created": PublicVideo;
  /** A video's editable fields changed through `PATCH /v1/videos/:id`. */
  "video.updated": PublicVideo;
  /** The transcoder started on the video. Sent once, not on progress reports. */
  "video.processing": PublicVideo;
  "video.ready": PublicVideo;
  "video.failed": PublicVideo;
  "video.trashed": PublicVideo;
  /** A trashed video was restored. */
  "video.restored": PublicVideo;
  "video.deleted": PublicVideo;
  /** Every AI stage of a run (transcript, captions, chapters, summary, search index) completed. */
  "video.ai.ready": PublicVideo;
  /** An AI run gave up: its retries ran out, or a failure would repeat (a refusal, a bad key). */
  "video.ai.failed": PublicVideo;
  /** A video's downloads (MKT-07) are ready: after its transcode, or after `mp4Support` was turned on. */
  "video.static_renditions.ready": { video: PublicVideo; staticRenditions: PublicStaticRendition[] };
  /** A caption track was added or replaced (generated, translated or uploaded). */
  "video.captions.ready": { video: PublicVideo; track: CaptionTrackEvent };
  /** A caption track was deleted. */
  "video.captions.deleted": { video: PublicVideo; track: CaptionTrackEvent };
  /** The video became public: its visibility changed, or its scheduled time came. */
  "video.published": PublicVideo;
  /** A review step: requested, approved, changes requested, or a comment. */
  "video.review.updated": { video: PublicVideo; review: ReviewEvent };
  /** The video's accessibility became complete (reviewed captions and a stated audio description). */
  "video.accessibility.complete": PublicVideo;
  /** A complete video fell out of compliance: its reviewed captions went, or the audio description statement was cleared. */
  "video.accessibility.incomplete": PublicVideo;
  /** An identified viewer watched 90% of the video, the first time. */
  "video.viewer.completed": { video: PublicVideo; viewer: ViewerProgressEvent };
  /** An owner or admin took the video down; it no longer plays. */
  "video.taken_down": PublicVideo;
  /** A taken-down video was reinstated and plays again. */
  "video.reinstated": PublicVideo;
  /** A viewer reported a video from its watch page or embed. */
  "abuse_report.created": { video: PublicVideo; report: AbuseReportEvent };
  /** A direct upload was created; its draft video exists and the URL is live. */
  "upload.created": PublicUpload;
  /** The browser finished a direct upload; its video is queued for processing. */
  "upload.completed": PublicUpload;
  /** The developer cancelled a direct upload; its draft was deleted. */
  "upload.cancelled": PublicUpload;
  /** A direct upload was not finished in time; its draft was deleted. */
  "upload.timed_out": PublicUpload;
  /** The browser aborted a direct upload; its video failed (`video.failed`). */
  "upload.errored": PublicUpload;
  /** A live stream was created. */
  "live_stream.created": PublicLiveStream;
  /** A live stream's settings changed through `PATCH /v1/live-streams/:id`. */
  "live_stream.updated": PublicLiveStream;
  /** An encoder connected; no playable output yet. A new session started, or a dropped encoder came back. */
  "live_stream.connected": PublicLiveStream;
  /** The stream is playable. */
  "live_stream.active": PublicLiveStream;
  /** The encoder dropped; the session stays open for the reconnect window. */
  "live_stream.disconnected": PublicLiveStream;
  /** The stream is back to idle: its session ended, or it was enabled again. */
  "live_stream.idle": PublicLiveStream;
  /** The stream was disabled and refuses encoders. */
  "live_stream.disabled": PublicLiveStream;
  "live_stream.deleted": PublicLiveStream;
  /** A live session ended, with the reason and (once recorded, L7) its recording's video ID. */
  "live_session.ended": PublicLiveSession & { liveStream: PublicLiveStream };
  /** A simulcast target was added to a live stream. */
  "simulcast_target.created": PublicSimulcastTarget;
  /** A simulcast target's name, server, key or enabled flag changed. */
  "simulcast_target.updated": PublicSimulcastTarget;
  "simulcast_target.deleted": PublicSimulcastTarget;
  /** The live worker is connecting to the target. */
  "simulcast_target.starting": PublicSimulcastTarget;
  /** The stream is being forwarded to the target. */
  "simulcast_target.live": PublicSimulcastTarget;
  /** The connection to the target dropped; the worker tries again after a backoff. `lastError` says why. */
  "simulcast_target.retrying": PublicSimulcastTarget;
  /** The worker gave up on the target after repeated failures. `lastError` says why. */
  "simulcast_target.failed": PublicSimulcastTarget;
  /** Forwarding stopped: the session ended or the target was disabled. */
  "simulcast_target.idle": PublicSimulcastTarget;
  /** Sent on demand from `POST /v1/webhooks/:id/test`, ignoring the endpoint's filter. */
  "webhook.test": { message: string };
}

export type WebhookEventType = keyof WebhookEventData;

/** Event types an endpoint can subscribe to (`webhook.test` is always delivered on request). */
export const SUBSCRIBABLE_EVENT_TYPES = [
  "video.created",
  "video.updated",
  "video.processing",
  "video.ready",
  "video.failed",
  "video.trashed",
  "video.restored",
  "video.deleted",
  "video.ai.ready",
  "video.ai.failed",
  "video.captions.ready",
  "video.captions.deleted",
  "video.static_renditions.ready",
  "video.published",
  "video.review.updated",
  "video.accessibility.complete",
  "video.accessibility.incomplete",
  "video.viewer.completed",
  "video.taken_down",
  "video.reinstated",
  "abuse_report.created",
  "upload.created",
  "upload.completed",
  "upload.cancelled",
  "upload.timed_out",
  "upload.errored",
  "live_stream.created",
  "live_stream.updated",
  "live_stream.connected",
  "live_stream.active",
  "live_stream.disconnected",
  "live_stream.idle",
  "live_stream.disabled",
  "live_stream.deleted",
  "live_session.ended",
  "simulcast_target.created",
  "simulcast_target.updated",
  "simulcast_target.deleted",
  "simulcast_target.starting",
  "simulcast_target.live",
  "simulcast_target.retrying",
  "simulcast_target.failed",
  "simulcast_target.idle",
] as const satisfies readonly WebhookEventType[];

export type SubscribableEventType = (typeof SUBSCRIBABLE_EVENT_TYPES)[number];

/** The JSON body POSTed to an endpoint. */
export interface WebhookEvent<T extends WebhookEventType = WebhookEventType> {
  id: string;
  type: T;
  createdAt: string;
  data: WebhookEventData[T];
}
