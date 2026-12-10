/** Whether `pathname` is `target` or somewhere below it. */
export function isNavActive(pathname: string, target: string): boolean {
  return pathname === target || pathname.startsWith(`${target}/`);
}

/** Whether a nav entry is the current one: its own path, or one of the paths it also stands for. */
export function isNavItemActive(pathname: string, item: { to: string; matches?: readonly string[] }): boolean {
  return [item.to, ...(item.matches ?? [])].some((target) => isNavActive(pathname, target));
}
