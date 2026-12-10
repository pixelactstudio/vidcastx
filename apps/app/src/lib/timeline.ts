interface Timed {
  start: number;
}

/**
 * Index of the last item that has started at `time` (items sorted by start),
 * or -1 before the first one. Used to highlight the current chapter or
 * transcript line.
 */
export function activeIndexAt(items: readonly Timed[], time: number): number {
  let low = 0;
  let high = items.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const item = items[middle];
    if (item !== undefined && item.start <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}
