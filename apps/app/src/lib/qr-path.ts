/** The dark modules of a QR code as one path in module units; a run of them in a row is one rectangle. */
export function qrPath(modules: readonly (readonly boolean[])[]): string {
  let path = "";
  for (const [y, row] of modules.entries()) {
    let from: number | null = null;
    // One step past the end closes a run that reaches the edge.
    for (let x = 0; x <= row.length; x += 1) {
      if (row[x]) {
        from ??= x;
      } else if (from !== null) {
        path += `M${String(from)} ${String(y)}h${String(x - from)}v1h-${String(x - from)}z`;
        from = null;
      }
    }
  }
  return path;
}
