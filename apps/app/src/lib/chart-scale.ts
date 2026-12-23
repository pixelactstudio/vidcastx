const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

/** Round tick values from 0 up to at least `peak`, in `steps` equal steps. Counts never get a step below 1. */
export function chartTicks(peak: number, steps = 4): number[] {
  const rough = Math.max(1, peak / steps);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const nice = NICE_STEPS.find((step) => step * magnitude >= rough && Number.isInteger(step * magnitude)) ?? 10;
  const step = nice * magnitude;
  return Array.from({ length: steps + 1 }, (_, index) => index * step);
}

/** Up to `count` evenly spread items, always the first and the last. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, index) => Math.round((index * (items.length - 1)) / (count - 1))).flatMap(
    (at) => items.slice(at, at + 1),
  );
}
