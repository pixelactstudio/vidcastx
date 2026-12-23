import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { formatDate } from "#app/lib/format";

/** Below this share of deliveries the success rate reads as a warning. */
const HEALTHY_RATE = 0.95;

export interface EndpointHealth {
  label: string;
  tone: "success" | "warning" | "destructive" | "muted";
}

/** An endpoint's state in one line: off, retrying, failing, or how much got through in the last 24 hours. */
export function endpointHealth(endpoint: WebhookEndpoint): EndpointHealth {
  if (!endpoint.enabled) return { label: "Disabled", tone: "muted" };
  if (endpoint.retrying > 0) return { label: `${String(endpoint.retrying)} failing · retrying`, tone: "warning" };
  if (endpoint.failingSince)
    return { label: `Failing since ${formatDate(endpoint.failingSince)}`, tone: "destructive" };
  const rate = endpoint.successRate24h;
  if (rate === null) return { label: "No deliveries in the last 24 h", tone: "muted" };
  // Rounded down, so "100%" only ever means every one.
  const percent = Math.floor(rate * 1000) / 10;
  return { label: `${String(percent)}% delivered · last 24 h`, tone: rate >= HEALTHY_RATE ? "success" : "warning" };
}
