const pad = (part: number) => String(part).padStart(2, "0");

/** The `YYYY-MM-DD` of a date in the viewer's zone, as a date field holds it. */
export function toDayValue(date: Date): string {
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A date field's value (`YYYY-MM-DD`, with or without `THH:mm`) in the viewer's zone; `undefined` when not one. */
export function parseDayValue(value: string): Date | undefined {
  if (value === "") return undefined;
  // Without a time, `new Date` would read the day as UTC and show the day before west of Greenwich.
  const date = new Date(value.includes("T") ? value : `${value}T00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
