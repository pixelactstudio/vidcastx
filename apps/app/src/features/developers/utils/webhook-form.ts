import type { WebhookEndpoint, WebhookEventType } from "#app/features/developers/constants/webhook-events";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";

/** What the endpoint form edits. */
export interface WebhookFormValues {
  url: string;
  description: string;
  enabled: boolean;
  /** Off means "every event"; on means only `events`. */
  filterEvents: boolean;
  events: WebhookEventType[];
  /**
   * The endpoint's filters no single tick stands for: `prefix.*` ones, and events this version does
   * not know. Saving puts them back (see `toWebhookBody`).
   */
  keptFilters: string[];
}

/** The body `POST /v1/webhooks` and `PATCH /v1/webhooks/:id` accept. */
export interface WebhookBody {
  url: string;
  description: string | null;
  enabled: boolean;
  /** Empty means every event. */
  events: string[];
}

/** Whether a filter (`video.ready`, `video.*`) lets an event through. */
function filterCovers(filter: string, event: WebhookEventType): boolean {
  return filter.endsWith(".*") ? event.startsWith(filter.slice(0, -1)) : filter === event;
}

/**
 * The filters to save: a `prefix.*` stays while all its events are ticked (so events added to
 * Vidcastx later still arrive), and gives way to the ticked ones otherwise. Filters for events
 * this version does not know always stay.
 */
export function selectedFilters({ events, keptFilters }: Pick<WebhookFormValues, "events" | "keptFilters">): string[] {
  const kept = keptFilters.filter((filter) =>
    WEBHOOK_EVENT_TYPES.every((type) => !filterCovers(filter, type) || events.includes(type)),
  );
  return [...kept, ...events.filter((event) => !kept.some((filter) => filterCovers(filter, event)))];
}

export function emptyWebhookForm(): WebhookFormValues {
  return { url: "", description: "", enabled: true, filterEvents: false, events: [], keptFilters: [] };
}

/** The form for editing an existing endpoint. An empty event list on the API means "every event". */
export function webhookFormFromEndpoint(endpoint: WebhookEndpoint): WebhookFormValues {
  const known: readonly string[] = WEBHOOK_EVENT_TYPES;
  return {
    url: endpoint.url,
    description: endpoint.description ?? "",
    enabled: endpoint.enabled,
    filterEvents: endpoint.events.length > 0,
    events: WEBHOOK_EVENT_TYPES.filter((type) => endpoint.events.some((filter) => filterCovers(filter, type))),
    keptFilters: endpoint.events.filter((filter) => !known.includes(filter)),
  };
}

export function toWebhookBody(values: WebhookFormValues): WebhookBody {
  const description = values.description.trim();
  return {
    url: values.url.trim(),
    description: description === "" ? null : description,
    enabled: values.enabled,
    events: values.filterEvents ? selectedFilters(values) : [],
  };
}

/** Ticks or unticks one event; the result keeps the order the API documents them in. */
export function toggleEvent(events: readonly WebhookEventType[], event: WebhookEventType, checked: boolean) {
  const next = new Set(events);
  if (checked) next.add(event);
  else next.delete(event);
  return WEBHOOK_EVENT_TYPES.filter((type) => next.has(type));
}
