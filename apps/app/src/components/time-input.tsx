import { useEffect, useState } from "react";

import { Input } from "@vidcastx/ui/components/input";
import { cn } from "@vidcastx/ui/lib/utils";

import { formatClock, parseClock } from "#app/lib/clock";

interface TimeInputProps {
  id?: string;
  /** The accessible name, when no visible label points at the field. */
  label?: string;
  /** Seconds. */
  value: number;
  onChange: (next: number) => void;
  /** Whole seconds read as `1:30`; milliseconds show only when there are some. Captions keep them. */
  compact?: boolean;
  className?: string;
}

/** A time of a video, typed as `m:ss.mmm` or seconds; anything else goes back to what it was on leaving the field. */
export function TimeInput({ id, label, value, onChange, compact = false, className }: TimeInputProps) {
  const shown = compact ? formatClock(value).replace(/\.000$/, "") : formatClock(value);
  const [text, setText] = useState(shown);
  useEffect(() => {
    setText(shown);
  }, [shown]);
  return (
    <Input
      id={id}
      aria-label={label}
      className={cn("font-mono text-sm tabular-nums", className)}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onBlur={() => {
        const parsed = parseClock(text);
        if (parsed === null) setText(shown);
        else onChange(parsed);
      }}
    />
  );
}
