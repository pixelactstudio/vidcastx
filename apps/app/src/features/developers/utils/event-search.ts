import { WEBHOOK_EVENT_GROUPS } from "#app/features/developers/constants/webhook-events";

/** The groups with the events whose name or sentence holds the words; all of them for an empty search. */
export function matchingGroups(query: string) {
  const words = query.trim().toLowerCase();
  if (words === "") return WEBHOOK_EVENT_GROUPS;
  return WEBHOOK_EVENT_GROUPS.map((group) => ({
    label: group.label,
    events: group.events.filter(
      (event) => event.type.includes(words) || event.description.toLowerCase().includes(words),
    ),
  })).filter((group) => group.events.length > 0);
}
