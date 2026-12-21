/** Where a docs page lives: on the docs site when its address is known, else just its path. */
export function docsLink(docsUrl: string | undefined, path: string): string | null {
  if (!docsUrl) return null;
  return `${docsUrl.replace(/\/+$/, "")}${path}`;
}

/** Queue names as people read them. */
const QUEUE_LABELS: Record<string, string> = {
  "video-transcode": "Transcoding",
  "video-ingest": "URL imports",
  "video-ai": "AI",
  "webhook-delivery": "Webhooks",
  live: "Live",
  email: "Email",
};

export function queueLabel(name: string): string {
  return QUEUE_LABELS[name] ?? name;
}

/** Issues that need action: errors and warnings, not the informational ones. */
export function needsAttention(issues: readonly { severity: "error" | "warning" | "info" }[]): number {
  return issues.filter((issue) => issue.severity !== "info").length;
}

/** `Up 12 days`, `Up 3 hours`, `Up 5 min`. */
export function uptimeText(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  if (days > 0) return `Up ${String(days)} ${days === 1 ? "day" : "days"}`;
  const hours = Math.floor(seconds / 3600);
  if (hours > 0) return `Up ${String(hours)} ${hours === 1 ? "hour" : "hours"}`;
  return `Up ${String(Math.floor(seconds / 60))} min`;
}
