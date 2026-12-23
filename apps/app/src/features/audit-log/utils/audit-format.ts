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

/**
 * The event's details as a person says them: `From Launch to Archive`, `Changed trash retention days`.
 * `names` (the list's own) turns folder and video IDs into names; an ID without one was deleted since.
 */
export function detailsSentence(details: Record<string, DetailValue>, names: Record<string, string>): string {
  const { from, to, changed, ...rest } = details;
  const isPlace = [from, to].some((value) => typeof value === "string" && value.startsWith("fld_"));
  const named = (value: DetailValue): string => {
    if (value === null) return isPlace ? "no folder" : "none";
    const text = valueText(value);
    return names[text] ?? (/^(?:fld|vid)_/.test(text) ? "a deleted folder or video" : text);
  };
  return [
    ...(from === undefined || to === undefined ? [] : [`From ${named(from)} to ${named(to)}`]),
    ...(typeof changed === "string" && changed !== ""
      ? [
          `Changed ${changed
            .split(",")
            .map((field) => fieldWords(field))
            .join(", ")}`,
        ]
      : []),
    ...Object.entries(rest).map(([key, value]) => {
      const label = fieldWords(key);
      return `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${named(value)}`;
    }),
  ].join(" · ");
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
