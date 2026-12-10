export type DeliveryStatus = "pending" | "succeeded" | "failed";

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: "Pending",
  succeeded: "Delivered",
  failed: "Failed",
};

export function deliveryBadgeVariant(status: DeliveryStatus): "secondary" | "default" | "destructive" {
  if (status === "succeeded") return "default";
  return status === "failed" ? "destructive" : "secondary";
}
