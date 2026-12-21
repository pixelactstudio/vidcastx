import type { AreaPoint } from "#app/components/area-chart";

/** A sample of the bitrate history as `GET /v1/live-streams/:id/health` returns it. */
export interface BitrateSample {
  /** ISO 8601; Eden may hand it over as a Date. */
  at: string | Date;
  kbps: number;
}

/** A sample under this share of the median counts as a dip. */
const DIP_SHARE = 0.75;

export function megabits(kbps: number): string {
  return `${(kbps / 1000).toFixed(1)} Mb/s`;
}

function clockTime(at: string | Date): string {
  return new Date(at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

function median(samples: readonly BitrateSample[]): number {
  const sorted = samples.map((sample) => sample.kbps).toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** The history as chart points in Mb/s, the dips noted, and the deepest dip in words (null when there is none). */
export function bitrateChart(samples: readonly BitrateSample[]): { points: AreaPoint[]; dip: string | null } {
  const threshold = median(samples) * DIP_SHARE;
  const dips = samples.filter((sample) => sample.kbps < threshold);
  const [deepest] = dips.toSorted((a, b) => a.kbps - b.kbps);
  return {
    points: samples.map((sample) => ({
      key: new Date(sample.at).toISOString(),
      value: sample.kbps / 1000,
      title: clockTime(sample.at),
      text: megabits(sample.kbps),
      note: sample.kbps < threshold ? "Dip" : null,
    })),
    dip: deepest ? `Dip at ${clockTime(deepest.at)} · ${megabits(deepest.kbps)}` : null,
  };
}
