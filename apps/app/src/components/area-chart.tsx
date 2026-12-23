import { useState } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

export interface AreaPoint {
  key: string;
  value: number;
  /** The tooltip's first line: the day or moment. */
  title: string;
  /** The tooltip's figure, such as `196 views`. */
  text: string;
  /** A last line, such as a note on that day. */
  note?: string | null;
  /** Keeps a dot on the line, for a point worth finding again. */
  marked?: boolean;
}

interface AreaChartProps {
  /** Names the list of values screen readers get instead of the drawing. */
  label: string;
  points: readonly AreaPoint[];
  /** From 0 to the top of the scale. */
  ticks: readonly number[];
  formatTick: (value: number) => string;
  /** Spread evenly along the bottom. */
  axis: readonly string[];
  /** `bars` draws one bar per point instead of the line and its area. */
  kind?: "line" | "bars";
  /** The same moments of the period before, drawn as a grey dashed line. */
  compare?: readonly number[];
  /** Named moments, from 0 (left) to 1 (right). */
  markers?: readonly { at: number; label: string }[];
  className?: string;
}

const percent = (value: number) => `${String(value * 100)}%`;

/** One series over time as a line with a soft area, its values under the pointer. */
export function AreaChart({
  label,
  points,
  ticks,
  formatTick,
  axis,
  kind = "line",
  compare,
  markers = [],
  className,
}: AreaChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const top = ticks.at(-1) ?? 1;
  const last = Math.max(1, points.length - 1);
  const bars = kind === "bars";
  // A bar stands in the middle of its share of the width; a line reaches both edges.
  const xOf = (index: number) => (bars ? (index + 0.5) / points.length : index / last);
  const yOf = (value: number) => 1 - Math.min(1, value / top);
  const path = (values: readonly number[]) =>
    values.map((value, index) => `${String(xOf(index) * 100)},${String(yOf(value) * 100)}`).join(" ");
  const line = path(points.map((point) => point.value));
  const hovered = active === null ? undefined : points[active];
  const marked = points.flatMap((point, index) => (point.marked ? [{ point, index }] : []));

  return (
    <figure className={cn("flex flex-col gap-2", className)}>
      <div className="flex gap-2">
        <div aria-hidden className="text-muted-foreground relative w-9 shrink-0 text-xs tabular-nums">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: percent(yOf(tick)) }}>
              {formatTick(tick)}
            </span>
          ))}
        </div>
        <div
          aria-hidden
          className={cn("relative min-w-0 flex-1", bars ? "h-44" : "h-52")}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width;
            const at = bars ? Math.floor(x * points.length) : Math.round(x * last);
            setActive(Math.min(points.length - 1, Math.max(0, at)));
          }}
          onPointerLeave={() => {
            setActive(null);
          }}
        >
          {ticks.map((tick) => (
            <span key={tick} className="absolute inset-x-0 border-t" style={{ top: percent(yOf(tick)) }} />
          ))}
          {markers.map((marker) => (
            <span
              key={`${String(marker.at)}-${marker.label}`}
              className="text-muted-foreground absolute inset-y-0 max-w-28 truncate border-l pt-1 pl-1 text-xs"
              style={{ left: percent(marker.at) }}
            >
              {marker.label}
            </span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {compare ? (
              <polyline
                points={path(compare)}
                fill="none"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
                className="stroke-icon"
              />
            ) : null}
            {bars ? null : (
              <>
                <polygon points={`0,100 ${line} 100,100`} className="fill-chart-1/10" />
                <polyline
                  points={line}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="stroke-chart-1"
                />
              </>
            )}
          </svg>
          {bars
            ? points.map((point, index) => (
                <span
                  key={point.key}
                  className={cn(
                    "bg-chart-3 absolute bottom-0 max-w-8 -translate-x-1/2 rounded-t-sm",
                    active !== null && active !== index && "opacity-50",
                  )}
                  style={{
                    left: percent(xOf(index)),
                    width: percent(0.68 / points.length),
                    height: percent(1 - yOf(point.value)),
                  }}
                />
              ))
            : null}
          {marked.map(({ point, index }) => (
            <span
              key={point.key}
              className="bg-chart-1 ring-card absolute size-2.5 -translate-1/2 rounded-full ring-2"
              style={{ left: percent(xOf(index)), top: percent(yOf(point.value)) }}
            />
          ))}
          {hovered && active !== null ? (
            <>
              {bars ? null : (
                <>
                  <span className="bg-input absolute inset-y-0 w-px" style={{ left: percent(xOf(active)) }} />
                  <span
                    className="bg-chart-1 ring-card absolute size-3 -translate-1/2 rounded-full ring-2"
                    style={{ left: percent(xOf(active)), top: percent(yOf(hovered.value)) }}
                  />
                </>
              )}
              <div
                className={cn(
                  "bg-popover pointer-events-none absolute top-0 z-10 flex w-max max-w-56 flex-col gap-0.5 rounded-lg border px-3 py-2 text-xs shadow-lg",
                  xOf(active) > 0.6 ? "-translate-x-[calc(100%+0.75rem)]" : "translate-x-3",
                )}
                style={{ left: percent(xOf(active)) }}
              >
                <span className="text-muted-foreground">{hovered.title}</span>
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <span className="bg-chart-1 size-2 rounded-[2px]" />
                  {hovered.text}
                </span>
                {hovered.note ? <span className="text-muted-foreground">{hovered.note}</span> : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
      <figcaption
        className={cn(
          "text-muted-foreground flex pl-11 text-xs",
          // One label per bar sits under its bar.
          bars && axis.length === points.length ? "*:flex-1 *:text-center" : "justify-between",
        )}
      >
        {axis.map((text, index) => (
          <span key={`${String(index)}-${text}`}>{text}</span>
        ))}
      </figcaption>
      <ol aria-label={label} className="sr-only">
        {points.map((point) => (
          <li key={point.key}>{[point.title, point.text, point.note].filter(Boolean).join(", ")}</li>
        ))}
      </ol>
    </figure>
  );
}
