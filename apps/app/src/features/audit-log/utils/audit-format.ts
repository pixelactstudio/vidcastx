import type { AuditEvent } from "#app/features/audit-log/api/audit-queries";
import { AUDIT_ACTIONS, AUDIT_KINDS } from "#app/features/audit-log/constants/audit-terms";

/** `member.role_changed` → `Member role changed`; an action without a name of its own reads as its words. */
export function actionLabel(action: string): string {
  const known = AUDIT_ACTIONS[action];
  if (known) return known;
  const words = action.replaceAll(/[._]+/g, " ").trim();
  return words.length === 0 ? action : words.charAt(0).toUpperCase() + words.slice(1);
}

export function capitalize(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

type DetailValue = AuditEvent["details"][string];

/** Parts of setting names that are not ordinary words, as they are written. */
const SPECIAL_WORDS: Record<string, string> = {
  ai: "AI",
  av1: "AV1",
  dvr: "DVR",
  hevc: "HEVC",
  hls: "HLS",
  id: "ID",
  lti: "LTI",
  mp4: "MP4",
  url: "URL",
};

/** `trashRetentionDays` or `reconnect_window` in words: `trash retention days`. */
function fieldWords(field: string): string {
  return field
    .replaceAll(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(/[\s_]+/)
    .map((word) => SPECIAL_WORDS[word.toLowerCase()] ?? word.toLowerCase())
    .join(" ");
}

function videos(count: DetailValue): string {
  return `${String(count)} ${count === 1 ? "video" : "videos"}`;
}

/** Actions whose details only make sense together. */
const PHRASES: Record<string, (details: AuditEvent["details"]) => string> = {
  "member.folder_access_changed": ({ restricted, folders }) =>
    restricted === true ? `limited to ${String(folders || "no folder")}` : "every folder",
  "organization.export_requested": ({ query }) =>
    typeof query === "string" && query !== "" ? `videos matching “${query}”` : "everything",
  "video.legal_hold_placed": ({ videos: count }) => `${videos(count ?? 0)} held`,
  "video.legal_hold_lifted": ({ videos: count }) => `${videos(count ?? 0)} released`,
};

/**
 * An event's details as a person says them: `from viewer to member`, `limited to Schools, Talks`.
 * `names` (the list's own) turns folder and video IDs into names; an ID without one was deleted since.
 */
export function detailsSentence(
  action: string,
  details: AuditEvent["details"],
  names: Record<string, string>,
): string {
  const phrase = PHRASES[action];
  if (phrase) return phrase(details);
  const { from, to, changed, role, ...rest } = details;
  const isPlace = [from, to].some((value) => typeof value === "string" && value.startsWith("fld_"));
  const named = (value: DetailValue): string => {
    if (value === null) return isPlace ? "no folder" : "none";
    if (typeof value === "boolean") return value ? "yes" : "no";
    const text = String(value);
    return names[text] ?? (/^(?:fld|vid)_/.test(text) ? "a deleted folder or video" : text);
  };
  return [
    ...(from === undefined || to === undefined ? [] : [`from ${named(from)} to ${named(to)}`]),
    ...(typeof changed === "string" && changed !== ""
      ? [
          changed
            .split(",")
            .map((field) => fieldWords(field))
            .join(", "),
        ]
      : []),
    ...(typeof role === "string" && role !== "" ? [`as ${role}`] : []),
    ...Object.entries(rest).map(([key, value]) => `${fieldWords(key)}: ${named(value)}`),
  ].join(" · ");
}

/** What the event is about in one line: `Member · from viewer to member`. */
export function targetLine(event: AuditEvent, names: Record<string, string>): string {
  const kind = AUDIT_KINDS.find((entry) => entry.value === event.targetType);
  return [
    kind?.one ?? capitalize(fieldWords(event.targetType)),
    detailsSentence(event.action, event.details, names),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The name of an actor label such as `Maya Chen <maya@acme.test>`. */
export function actorName(label: string): string {
  const at = label.indexOf(" <");
  return at > 0 ? label.slice(0, at) : label;
}

export const ACTOR_KINDS: Record<AuditEvent["actorType"], string> = {
  user: "Person",
  api_key: "API key",
  instance_admin: "Server administrator",
  system: "System",
};

/** `1:52 PM` today, `Dec 7, 4:18 PM` this year, with the year before that. In the viewer's time zone. */
export function formatWhen(value: string | Date, now = new Date()): string {
  const at = new Date(value);
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (at.toDateString() === now.toDateString()) return time;
  const day = at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${day}, ${time}`;
}

/** The day `days` before `now`, `YYYY-MM-DD`. */
export function daysAgoDate(days: number, now = Date.now()): string {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
