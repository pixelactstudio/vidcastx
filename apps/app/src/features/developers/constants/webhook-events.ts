import type { Treaty } from "@elysiajs/eden";
import type { SubscribableEventType } from "@server/webhooks/events";

import type { api } from "#app/lib/api";

/** An event type an endpoint can subscribe to (the API also takes `prefix.*` filters). */
export type WebhookEventType = SubscribableEventType;

interface WebhookEvent {
  readonly type: WebhookEventType;
  readonly description: string;
}

interface WebhookEventGroup {
  readonly label: string;
  readonly events: readonly WebhookEvent[];
}

/** Every event with what it means, grouped and ordered as the form lists them. */
const EVENT_GROUPS = [
  {
    label: "Videos",
    events: [
      { type: "video.created", description: "A video was created, before its file is uploaded." },
      { type: "video.updated", description: "A video’s details were changed." },
      { type: "video.processing", description: "Processing of an uploaded video started." },
      { type: "video.ready", description: "A video finished processing and can be played." },
      { type: "video.failed", description: "Processing a video failed." },
      { type: "video.static_renditions.ready", description: "A video’s MP4 or M4A downloads are ready." },
      { type: "video.published", description: "A video became public, at once or at its scheduled time." },
      { type: "video.viewer.completed", description: "A viewer you named in a token watched 90% for the first time." },
      { type: "video.trashed", description: "A video was moved to the trash." },
      { type: "video.restored", description: "A video was restored from the trash." },
      { type: "video.deleted", description: "A video was deleted permanently." },
    ],
  },
  {
    label: "Captions, AI and accessibility",
    events: [
      { type: "video.captions.ready", description: "A caption track was added or replaced." },
      { type: "video.captions.deleted", description: "A caption track was deleted." },
      { type: "video.ai.ready", description: "Captions, chapters, summary and search index are ready." },
      { type: "video.ai.failed", description: "AI processing of a video gave up." },
      {
        type: "video.accessibility.complete",
        description: "A video has reviewed captions and a stated audio description.",
      },
      {
        type: "video.accessibility.incomplete",
        description: "A complete video lost its reviewed captions or audio description.",
      },
    ],
  },
  {
    label: "Reviews and reports",
    events: [
      { type: "video.review.updated", description: "A review was requested, decided or commented on." },
      { type: "abuse_report.created", description: "A viewer reported a video from its watch page or embed." },
      { type: "video.taken_down", description: "A video was taken down and no longer plays." },
      { type: "video.reinstated", description: "A video that was taken down plays again." },
    ],
  },
  {
    label: "Direct uploads",
    events: [
      { type: "upload.created", description: "A direct upload was created, with its draft video." },
      { type: "upload.completed", description: "A browser finished a direct upload and its video was queued." },
      { type: "upload.cancelled", description: "A direct upload was cancelled and its draft deleted." },
      {
        type: "upload.timed_out",
        description: "A direct upload expired before it was finished and its draft was deleted.",
      },
      { type: "upload.errored", description: "The browser aborted a direct upload and its video failed." },
    ],
  },
  {
    label: "Live streams",
    events: [
      { type: "live_stream.created", description: "A live stream was created." },
      { type: "live_stream.updated", description: "A live stream’s settings were changed." },
      { type: "live_stream.connected", description: "An encoder connected to a live stream." },
      { type: "live_stream.active", description: "A live stream can be watched." },
      { type: "live_stream.disconnected", description: "A live stream’s encoder dropped; it may reconnect." },
      { type: "live_stream.idle", description: "A live stream is idle again." },
      { type: "live_stream.disabled", description: "A live stream was disabled." },
      { type: "live_stream.deleted", description: "A live stream was deleted." },
      { type: "live_session.ended", description: "A live session ended." },
    ],
  },
  {
    label: "Simulcast targets",
    events: [
      { type: "simulcast_target.created", description: "A simulcast target was added to a live stream." },
      { type: "simulcast_target.updated", description: "A simulcast target was changed." },
      { type: "simulcast_target.deleted", description: "A simulcast target was removed." },
      { type: "simulcast_target.starting", description: "Forwarding to a simulcast target is starting." },
      { type: "simulcast_target.live", description: "A live stream is being forwarded to a simulcast target." },
      { type: "simulcast_target.retrying", description: "The connection to a simulcast target dropped; retrying." },
      {
        type: "simulcast_target.failed",
        description: "Forwarding to a simulcast target gave up after repeated failures.",
      },
      { type: "simulcast_target.idle", description: "Forwarding to a simulcast target stopped." },
    ],
  },
] as const satisfies readonly WebhookEventGroup[];

type ListedEventType = (typeof EVENT_GROUPS)[number]["events"][number]["type"];
type MissingEventType = Exclude<WebhookEventType, ListedEventType>;

/** The groups. An event the API sends and no group lists fails type-checking here, with its name. */
export const WEBHOOK_EVENT_GROUPS: [MissingEventType] extends [never]
  ? readonly WebhookEventGroup[]
  : MissingEventType = EVENT_GROUPS;

/** Every event with its description, in the order of the groups. */
export const WEBHOOK_EVENTS: readonly WebhookEvent[] = WEBHOOK_EVENT_GROUPS.flatMap((group) => group.events);

/** The events an endpoint can subscribe to, in the order the form lists them. */
export const WEBHOOK_EVENT_TYPES: readonly WebhookEventType[] = WEBHOOK_EVENTS.map((event) => event.type);

/** A webhook endpoint as the API lists it. */
export type WebhookEndpoint = Treaty.Data<typeof api.api.v1.webhooks.get>["webhooks"][number];
