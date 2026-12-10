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
}

/** The body `POST /v1/webhooks` and `PATCH /v1/webhooks/:id` accept. */
export interface WebhookBody {
  url: string;
  description: string | null;
  enabled: boolean;
  /** Empty means every event. */
  events: WebhookEventType[];
}

function isKnownEvent(value: string): value is WebhookEventType {
  return (WEBHOOK_EVENT_TYPES as readonly string[]).includes(value);
}

export function emptyWebhookForm(): WebhookFormValues {
  return { url: "", description: "", enabled: true, filterEvents: false, events: [] };
}

/** The form for editing an existing endpoint. An empty event list on the API means "every event". */
export function webhookFormFromEndpoint(endpoint: WebhookEndpoint): WebhookFormValues {
  const events = endpoint.events.filter((event) => isKnownEvent(event));
  return {
    url: endpoint.url,
    description: endpoint.description ?? "",
    enabled: endpoint.enabled,
    filterEvents: events.length > 0,
    events,
  };
}

export function toWebhookBody(values: WebhookFormValues): WebhookBody {
  const description = values.description.trim();
  return {
    url: values.url.trim(),
    description: description === "" ? null : description,
    enabled: values.enabled,
    events: values.filterEvents ? values.events : [],
  };
}

/** Ticks or unticks one event; the result keeps the order the API documents them in. */
export function toggleEvent(events: readonly WebhookEventType[], event: WebhookEventType, checked: boolean) {
  const next = new Set(events);
  if (checked) next.add(event);
  else next.delete(event);
  return WEBHOOK_EVENT_TYPES.filter((type) => next.has(type));
}
