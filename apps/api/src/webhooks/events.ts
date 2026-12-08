import type { CaptionSource } from "@vidcastx/database/schema/caption-schema";
import type { PublicVideo } from "@server/modules/v1/videos/presenter";

/** The caption track a `video.captions.ready` event is about. */
export interface CaptionTrackEvent {
  /** BCP 47 language tag, e.g. `en`. */
  language: string;
  label: string;
  source: CaptionSource;
}

/**
 * Every event VidcastX sends, mapped to its `data`. Video events carry the
 * same public video shape the API returns.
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
  "video.deleted": PublicVideo;
  /** Every AI stage of a run (transcript, captions, chapters, summary, search index) completed. */
  "video.ai.ready": PublicVideo;
  /** A caption track was added or replaced (generated, translated or uploaded). */
  "video.captions.ready": { video: PublicVideo; track: CaptionTrackEvent };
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
  "video.deleted",
  "video.ai.ready",
  "video.captions.ready",
] as const satisfies readonly WebhookEventType[];

export type SubscribableEventType = (typeof SUBSCRIBABLE_EVENT_TYPES)[number];

/** The JSON body POSTed to an endpoint. */
export interface WebhookEvent<T extends WebhookEventType = WebhookEventType> {
  id: string;
  type: T;
  createdAt: string;
  data: WebhookEventData[T];
}
