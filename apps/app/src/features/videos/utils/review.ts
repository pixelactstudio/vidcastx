export type ReviewStatus = "pending" | "approved" | "changes_requested";

/** How the dashboard names each review status (MKT-19). */
export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  changes_requested: "Changes requested",
};
