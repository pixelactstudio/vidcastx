/** A stream's DVR window as the dashboard shows it: `Off`, `2 h`, `30 min` or `45 s`. */
export function formatDvrWindow(seconds: number): string {
  if (seconds <= 0) return "Off";
  if (seconds % 3600 === 0) return `${String(seconds / 3600)} h`;
  if (seconds % 60 === 0) return `${String(seconds / 60)} min`;
  return `${String(seconds)} s`;
}
