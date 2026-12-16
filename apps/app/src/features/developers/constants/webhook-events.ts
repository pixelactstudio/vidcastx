import type { Treaty } from "@elysiajs/eden";

import type { api } from "#app/lib/api";

/** An event type an endpoint can subscribe to (the API also takes `prefix.*` filters). */
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

/** What each event means. A `Record` over the listed types: a listed event without a description fails type-checking. */
const EVENT_DESCRIPTIONS: Record<WebhookEventType, string> = {
  "video.created": "A video was created, before its file is uploaded.",
  "video.updated": "A video's details were changed.",
  "video.processing": "Processing of an uploaded video started.",
  "video.ready": "A video finished processing and can be played.",
  "video.failed": "Processing a video failed.",
  "video.ai.ready": "Captions, chapters, summary and search index are ready.",
  "video.ai.failed": "AI processing of a video gave up.",
  "video.captions.ready": "A caption track was added or replaced.",
  "video.captions.deleted": "A caption track was deleted.",
  "video.static_renditions.ready": "A video's MP4 or M4A downloads are ready.",
  "video.trashed": "A video was moved to the trash.",
  "video.restored": "A video was restored from the trash.",
  "video.deleted": "A video was deleted permanently.",
  "upload.created": "A direct upload was created, with its draft video.",
  "upload.completed": "A browser finished a direct upload and its video was queued.",
  "upload.cancelled": "A direct upload was cancelled and its draft deleted.",
  "upload.timed_out": "A direct upload expired before it was finished and its draft was deleted.",
  "upload.errored": "The browser aborted a direct upload and its video failed.",
  "live_stream.created": "A live stream was created.",
  "live_stream.updated": "A live stream's settings were changed.",
  "live_stream.connected": "An encoder connected to a live stream.",
  "live_stream.active": "A live stream can be watched.",
  "live_stream.disconnected": "A live stream's encoder dropped; it may reconnect.",
  "live_stream.idle": "A live stream is idle again.",
  "live_stream.disabled": "A live stream was disabled.",
  "live_stream.deleted": "A live stream was deleted.",
  "live_session.ended": "A live session ended.",
  "simulcast_target.created": "A simulcast target was added to a live stream.",
  "simulcast_target.updated": "A simulcast target was changed.",
  "simulcast_target.deleted": "A simulcast target was removed.",
  "simulcast_target.starting": "Forwarding to a simulcast target is starting.",
  "simulcast_target.live": "A live stream is being forwarded to a simulcast target.",
  "simulcast_target.retrying": "The connection to a simulcast target dropped; retrying.",
  "simulcast_target.failed": "Forwarding to a simulcast target gave up after repeated failures.",
  "simulcast_target.idle": "Forwarding to a simulcast target stopped.",
};

/** The events an endpoint can subscribe to, in the order the form lists them. */
export const WEBHOOK_EVENT_TYPES = [
  "video.created",
  "video.updated",
  "video.processing",
  "video.ready",
  "video.failed",
  "video.ai.ready",
  "video.ai.failed",
  "video.captions.ready",
  "video.captions.deleted",
  "video.static_renditions.ready",
  "video.trashed",
  "video.restored",
  "video.deleted",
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
] as const;

export const WEBHOOK_EVENTS = WEBHOOK_EVENT_TYPES.map((type) => ({ type, description: EVENT_DESCRIPTIONS[type] }));

/** A webhook endpoint as the API lists it. */
export type WebhookEndpoint = Treaty.Data<typeof api.api.v1.webhooks.get>["webhooks"][number];
