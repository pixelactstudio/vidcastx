import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import { formatDuration } from "#app/lib/format";
import { activeIndexAt } from "#app/lib/timeline";

interface TranscriptListProps {
  segments: readonly { start: number; text: string }[];
  currentTime: number;
  onSeek: (seconds: number) => void;
  /** Named between the lines, where each begins. */
  chapters?: readonly { start: number; title: string }[];
  /** Shows only the lines with this text, and marks it. */
  query?: string;
  /** Keeps the spoken line in view while the film plays. */
  follow?: boolean;
  /** A small line that scrolls in after the last one, such as where the words came from. */
  footer?: ReactNode;
  className?: string;
  /** The spoken line in grey instead of our orange: the pages of an organization. */
  neutral?: boolean;
}

/** The pattern that finds `query` as plain text, whatever its case. */
function textPattern(query: string): RegExp {
  return new RegExp(`(${query.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)})`, "iu");
}

function Marked({ text, pattern }: { text: string; pattern: RegExp | null }) {
  if (!pattern) return text;
  // Splitting on a captured pattern puts the matches at the odd places.
  return text.split(new RegExp(pattern, "giu")).map((part, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="text-foreground bg-transparent font-semibold">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** Timed transcript lines; the one being spoken is highlighted and a click seeks to it. */
export function TranscriptList({
  segments,
  currentTime,
  onSeek,
  chapters = [],
  query = "",
  follow = false,
  footer,
  className,
  neutral = false,
}: TranscriptListProps) {
  const active = activeIndexAt(segments, currentTime);
  const list = useRef<HTMLOListElement>(null);
  const pointed = useRef(false);
  const pattern = query === "" ? null : textPattern(query);
  // Times of an hour and more need a wider column, and every line the same one.
  const timeWidth = (segments.at(-1)?.start ?? 0) >= 3600 ? "w-14" : "w-9";

  useEffect(() => {
    const box = list.current;
    // Never under the pointer: someone is reading or about to click.
    if (!follow || query !== "" || !box || pointed.current || box.scrollHeight <= box.clientHeight) return;
    const line = box.querySelector<HTMLElement>('[aria-current="true"]');
    if (line) box.scrollTop = line.offsetTop - box.clientHeight / 3;
  }, [active, follow, query]);

  return (
    <ol
      ref={list}
      className={cn("relative flex max-h-96 flex-col overflow-y-auto motion-safe:scroll-smooth", className)}
      onPointerEnter={() => {
        pointed.current = true;
      }}
      onPointerLeave={() => {
        pointed.current = false;
      }}
    >
      {segments.map((segment, index) => {
        if (pattern && !pattern.test(segment.text)) return null;
        const before = segments[index - 1]?.start ?? -1;
        const heading = pattern
          ? undefined
          : chapters.findLast((chapter) => chapter.start <= segment.start && chapter.start > before);
        return (
          <li key={`${String(segment.start)}-${String(index)}`}>
            {heading ? <p className="text-foreground px-3 pt-4 pb-1 text-sm font-semibold">{heading.title}</p> : null}
            <button
              type="button"
              aria-current={index === active ? "true" : undefined}
              className={cn(
                "hover:bg-accent focus-visible:ring-ring flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset",
                index === active
                  ? cn(
                      "text-foreground",
                      neutral ? "bg-selected hover:bg-selected" : "bg-brand-subtle hover:bg-brand-subtle",
                    )
                  : "text-secondary-foreground",
              )}
              onClick={() => {
                onSeek(segment.start);
              }}
            >
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  timeWidth,
                  index !== active && "text-muted-foreground",
                  index === active && (neutral ? "font-semibold" : "text-brand-secondary font-medium"),
                )}
              >
                {formatDuration(segment.start)}
              </span>
              <span className="min-w-0 wrap-anywhere">
                <Marked text={segment.text} pattern={pattern} />
              </span>
            </button>
          </li>
        );
      })}
      {footer ? <li className="text-quaternary px-3 py-2 text-xs">{footer}</li> : null}
    </ol>
  );
}
