/** Whether `pathname` is `target` or somewhere below it. */
export function isNavActive(pathname: string, target: string): boolean {
  return pathname === target || pathname.startsWith(`${target}/`);
}

/** Whether a nav entry is the current one: its own path, one it also stands for, or a page below one it owns. */
export function isNavItemActive(
  pathname: string,
  item: { to: string; matches?: readonly string[]; owns?: readonly string[]; exact?: boolean },
): boolean {
  if (item.owns?.some((section) => pathname.startsWith(`${section}/`))) return true;
  if (item.exact) return pathname === item.to;
  return [item.to, ...(item.matches ?? [])].some((target) => isNavActive(pathname, target));
}
