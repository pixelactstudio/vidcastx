import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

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

/** A time of a video, typed as `m:ss.mmm` or seconds; anything else goes back to what it was on leaving the field or Enter. */
export function TimeInput({ id, label, value, onChange, compact = false, className }: TimeInputProps) {
  const shown = compact ? formatClock(value).replace(/\.000$/, "") : formatClock(value);
  const [text, setText] = useState(shown);
  useEffect(() => {
    setText(shown);
  }, [shown]);

  /** Hands over what was typed; false when it is not a time. */
  function commit(): boolean {
    if (text === shown) return true;
    const parsed = parseClock(text);
    if (parsed === null || parsed === value) setText(shown);
    else onChange(parsed);
    return parsed !== null;
  }

  return (
    <Input
      id={id}
      aria-label={label}
      className={cn("tabular-nums", className)}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        // Enter submits the form right after this: it must have the new time by then, and nothing typed wrong.
        if (!flushSync(commit)) event.preventDefault();
      }}
    />
  );
}
