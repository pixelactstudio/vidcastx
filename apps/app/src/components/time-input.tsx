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
  className?: string;
}

/** A time of a video, typed as `m:ss.mmm` or seconds; anything else goes back to what it was on leaving the field. */
export function TimeInput({ id, label, value, onChange, className }: TimeInputProps) {
  const [text, setText] = useState(formatClock(value));
  useEffect(() => {
    setText(formatClock(value));
  }, [value]);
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
        if (parsed === null) setText(formatClock(value));
        else onChange(parsed);
      }}
    />
  );
}
