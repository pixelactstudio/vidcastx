/** A count as a share of the total, in whole percent (0 when there is nothing to count). */
export function percentOf(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}
