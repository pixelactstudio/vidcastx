/** Whether `pathname` is `target` or somewhere below it. */
export function isNavActive(pathname: string, target: string): boolean {
  return pathname === target || pathname.startsWith(`${target}/`);
}
