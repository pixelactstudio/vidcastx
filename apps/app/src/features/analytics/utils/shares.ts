/** The biggest parts first, the small ones past `keep` added up as Other, each with its part of the total. */
export function topShares(
  rows: readonly { label: string; views: number }[],
  keep = 4,
): { label: string; views: number; share: number }[] {
  const total = rows.reduce((sum, row) => sum + row.views, 0);
  const sorted = rows.filter((row) => row.label !== "Other").toSorted((a, b) => b.views - a.views);
  const named = rows.length > keep + 1 ? sorted.slice(0, keep) : sorted;
  const rest = total - named.reduce((sum, row) => sum + row.views, 0);
  const all = rest > 0 ? [...named, { label: "Other", views: rest }] : named;
  return all.map((row) => ({ ...row, share: total > 0 ? row.views / total : 0 }));
}
