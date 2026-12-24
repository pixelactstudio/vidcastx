/** Up to two uppercase initials of a name or email. */
export function initialsOf(value: string): string {
  const words = value
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean);
  const letters = words.slice(0, 2).map((word) => word.charAt(0).toUpperCase());
  return letters.join("") || "?";
}
