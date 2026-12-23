import type { WebhookEventType } from "#app/features/developers/constants/webhook-events";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { ApiError } from "#app/lib/api-error";

/** An endpoint's address as its page is titled: without the scheme. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/** The endpoint's step in a page's trail: the phone's back title has room for the host only. */
export function endpointCrumb({ id, url }: { id: string; url: string }): PageCrumb {
  return { label: displayUrl(url), shortLabel: new URL(url).host, to: "/developers/webhooks", webhook: id };
}

export function endpointStatus(endpoint: { enabled: boolean; failingSince: Date | string | null }) {
  if (!endpoint.enabled) return "Disabled" as const;
  return endpoint.failingSince === null ? ("Enabled" as const) : ("Failing" as const);
}

/** The events an endpoint's filters let through; none of its own means every one. */
export function coveredEvents(filters: readonly string[]): readonly WebhookEventType[] {
  if (filters.length === 0) return WEBHOOK_EVENT_TYPES;
  return WEBHOOK_EVENT_TYPES.filter((type) =>
    filters.some((filter) => (filter.endsWith(".*") ? type.startsWith(filter.slice(0, -1)) : filter === type)),
  );
}

/** `WEBHOOKS_ENABLED=false` on the server: nothing broke, it simply has none. */
export function webhooksTurnedOff(error: unknown): boolean {
  return error instanceof ApiError && error.code === "feature_off";
}

/** The API's refusal of an address, as the sentence under the field; null for any other failure. */
export function urlProblem(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 400 || !error.message.startsWith("URL ")) return null;
  return error.message.includes("private")
    ? "The address must be public. This one points into a private network."
    : `${error.message}.`;
}
