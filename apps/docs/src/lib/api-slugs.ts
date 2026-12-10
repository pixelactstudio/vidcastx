/** A URL segment from a name: `"Create a direct upload"` → `"create-a-direct-upload"`. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
}
