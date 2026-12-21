import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";

export type DeliveryStatus = WebhookDelivery["status"];

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: "Pending",
  succeeded: "Delivered",
  failed: "Failed",
};

interface DeliveryState {
  status: DeliveryStatus;
  attemptCount: number;
  lastResponseCode: number | null;
}

/** A delivery's badge: its response code and what became of it, e.g. "500 · Retrying". */
export function deliveryBadge({ status, attemptCount, lastResponseCode }: DeliveryState): {
  label: string;
  variant: "success" | "warning" | "destructive" | "secondary";
} {
  const code = lastResponseCode === null ? "" : `${String(lastResponseCode)} · `;
  if (status === "succeeded") {
    return attemptCount > 1
      ? { label: `${code}after retry`, variant: "warning" }
      : { label: `${code}${DELIVERY_STATUS_LABELS.succeeded}`, variant: "success" };
  }
  if (status === "failed") return { label: `${code}${DELIVERY_STATUS_LABELS.failed}`, variant: "destructive" };
  if (attemptCount > 0) return { label: `${code}Retrying`, variant: "destructive" };
  return { label: DELIVERY_STATUS_LABELS.pending, variant: "secondary" };
}

/** The reason phrases receivers answer with most; any other code is shown alone. */
const REASONS: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

/** "500 Internal Server Error · 1.2 s"; "No response" when the receiver never answered. */
export function responseSummary(code: number | null, durationMs: number | null): string {
  const reason = code === null ? undefined : REASONS[code];
  const status = code === null ? "No response" : `${String(code)}${reason ? ` ${reason}` : ""}`;
  if (durationMs === null) return status;
  const took = durationMs < 1000 ? `${String(durationMs)} ms` : `${(durationMs / 1000).toFixed(1)} s`;
  return `${status} · ${took}`;
}
