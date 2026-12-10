/** Lowercase, dash-separated, URL-safe slug from a display name. */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\da-z]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** A slug that is unlikely to collide: the name's slug plus a short random suffix. */
export function uniqueSlug(name: string, random: () => number = Math.random): string {
  const suffix = Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, "0");
  const base = slugify(name);
  return base ? `${base}-${suffix}` : `org-${suffix}`;
}
