/** `member.role_changed` → `Member role changed`. */
export function actionLabel(action: string): string {
  const words = action.replaceAll(/[._]+/g, " ").trim();
  return words.length === 0 ? action : words.charAt(0).toUpperCase() + words.slice(1);
}

type DetailValue = string | number | boolean | null;

function valueText(value: DetailValue): string {
  if (value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** The event's details on one line: `from: member · to: admin`. */
export function detailsText(details: Record<string, DetailValue>): string {
  return Object.entries(details)
    .map(([key, value]) => `${key.replaceAll("_", " ")}: ${valueText(value)}`)
    .join(" · ");
}

/** The name of an actor label such as `Maya Chen <maya@acme.test>`. */
export function actorName(label: string): string {
  const at = label.indexOf(" <");
  return at > 0 ? label.slice(0, at) : label;
}

/** The day `days` before `now`, `YYYY-MM-DD`. */
export function daysAgoDate(days: number, now = Date.now()): string {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
