import { useId, useState } from "react";
import { Calendar as CalendarIcon } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Calendar } from "@vidcastx/ui/components/calendar";
import { fieldSurface, Input } from "@vidcastx/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { cn } from "@vidcastx/ui/lib/utils";

import { InvalidMark } from "#app/components/invalid-mark";
import { parseDayValue, toDayValue } from "#app/lib/day-value";
import { formatDateTime } from "#app/lib/format";

/** The time a day gets until one is typed. */
const DEFAULT_TIME = "09:00";

interface DateFieldProps {
  id?: string;
  /** Names a field that has no visible label. */
  label?: string;
  /** `YYYY-MM-DD`, or `YYYY-MM-DDTHH:mm` with `time`; empty for none. */
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  time?: boolean;
  /** Leaves out "Clear date": the field always holds a day. */
  required?: boolean;
  /** The last day that can be picked, `YYYY-MM-DD`. */
  max?: string;
  "aria-invalid"?: boolean;
  className?: string;
}

/** A day, or a day and a time, picked from a calendar. */
export function DateField({
  id,
  label,
  value,
  onValueChange,
  onBlur,
  time = false,
  required = false,
  max,
  className,
  ...aria
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const picked = parseDayValue(value);
  const last = max === undefined ? undefined : parseDayValue(max);
  const clock = value.slice(11, 16) || DEFAULT_TIME;
  const day = picked?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const shown = (time && picked ? formatDateTime(picked) : day) ?? "Pick a date";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onBlur?.();
      }}
    >
      <PopoverTrigger
        id={id}
        aria-label={label}
        // A label replaces the button's text as its name, so the picked day is read after it.
        aria-describedby={valueId}
        className={cn(fieldSurface, "flex h-9 w-full items-center gap-2 px-2.75 text-left text-sm", className)}
        {...aria}
      >
        <CalendarIcon className="text-icon size-4 shrink-0" />
        <span id={valueId} className={cn("truncate tabular-nums", picked ? null : "text-muted-foreground")}>
          {shown}
        </span>
        {aria["aria-invalid"] ? <InvalidMark className="ml-auto" /> : null}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-2 p-2">
        <Calendar
          mode="single"
          selected={picked}
          defaultMonth={picked ?? last}
          disabled={last ? { after: last } : undefined}
          onSelect={(next) => {
            if (!next) return;
            onValueChange(time ? `${toDayValue(next)}T${clock}` : toDayValue(next));
            if (!time) setOpen(false);
          }}
        />
        {time ? (
          <Input
            type="time"
            aria-label="Time"
            disabled={!picked}
            value={picked ? clock : ""}
            onChange={(event) => {
              if (picked && event.target.value) onValueChange(`${toDayValue(picked)}T${event.target.value}`);
            }}
          />
        ) : null}
        {picked && !required ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              onValueChange("");
              setOpen(false);
            }}
          >
            Clear date
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
