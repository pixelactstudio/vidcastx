import type { PointerEvent as ReactPointerEvent } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { StoryboardFrame as Frame } from "#app/lib/storyboard";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { MIN_CLIP_SECONDS } from "#app/features/videos/validator/media-schema";
import { spread } from "#app/lib/chart-scale";
import { formatDuration } from "#app/lib/format";

const FRAMES = 8;
/** What one press of an arrow key moves a handle by. */
const STEP_SECONDS = 1;

interface ClipRangeProps {
  duration: number;
  start: number;
  end: number;
  frames: readonly Frame[];
  onChange: (range: { start: number; end: number }) => void;
}

/** The video as a strip of frames, with a handle at each end of the part to keep. */
export function ClipRange({ duration, start, end, frames, onChange }: ClipRangeProps) {
  const at = (seconds: number) => `${String((Math.min(duration, Math.max(0, seconds)) / duration) * 100)}%`;
  const move = (edge: "start" | "end", seconds: number) => {
    const rounded = Math.round(seconds * 10) / 10;
    if (edge === "start") onChange({ start: Math.max(0, Math.min(rounded, end - MIN_CLIP_SECONDS)), end });
    else onChange({ start, end: Math.min(duration, Math.max(rounded, start + MIN_CLIP_SECONDS)) });
  };
  const drag = (edge: "start" | "end") => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const strip = event.currentTarget.parentElement?.getBoundingClientRect();
    if (strip) move(edge, ((event.clientX - strip.left) / strip.width) * duration);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="bg-media-placeholder relative h-14 touch-none rounded-md">
        <div className="flex size-full overflow-hidden rounded-md">
          {spread(frames, FRAMES).map((frame) => (
            <StoryboardFrame key={frame.start} frame={frame} className="h-full min-w-0 flex-1" />
          ))}
        </div>
        <span aria-hidden className="bg-background/70 absolute inset-y-0 left-0" style={{ width: at(start) }} />
        <span aria-hidden className="bg-background/70 absolute inset-y-0 right-0" style={{ left: at(end) }} />
        <span
          aria-hidden
          className="border-primary absolute inset-y-0 border-y-2"
          style={{ left: at(start), width: at(end - start) }}
        />
        {(["start", "end"] as const).map((edge) => {
          const value = edge === "start" ? start : end;
          return (
            <div
              key={edge}
              role="slider"
              tabIndex={0}
              aria-label={edge === "start" ? "Clip start" : "Clip end"}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={value}
              aria-valuetext={formatDuration(value)}
              className={cn(
                "bg-primary focus-visible:ring-ring/50 absolute inset-y-0 flex w-2.5 cursor-ew-resize items-center justify-center outline-none focus-visible:ring-4",
                edge === "start" ? "rounded-l-md" : "-translate-x-full rounded-r-md",
              )}
              style={{ left: at(value) }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={drag(edge)}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") move(edge, value - STEP_SECONDS);
                if (event.key === "ArrowRight") move(edge, value + STEP_SECONDS);
              }}
            >
              <span aria-hidden className="bg-primary-foreground/80 h-4 w-0.5 rounded-full" />
            </div>
          );
        })}
      </div>
      <div aria-hidden className="text-muted-foreground flex justify-between font-mono text-xs">
        {[0, 0.25, 0.5, 0.75, 1].map((part) => (
          <span key={part}>{formatDuration(duration * part)}</span>
        ))}
      </div>
    </div>
  );
}
