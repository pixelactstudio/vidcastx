import type { ComponentProps } from "react";
import { useState } from "react";
import { XClose } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

import { InvalidMark } from "#app/components/invalid-mark";

interface ChipsInputProps extends Omit<ComponentProps<"input">, "value" | "onChange" | "defaultValue"> {
  value: readonly string[];
  onChange: (value: string[]) => void;
  /** Turns what was typed into the stored text; an empty result adds nothing. */
  normalize?: (text: string) => string;
}

const SEPARATORS = /[,\n]+/;

/**
 * A list typed one entry at a time: Enter, a comma or leaving the field adds it, Backspace in the empty
 * box takes the last one out. Pasting a separated list adds every entry.
 */
export function ChipsInput({ value, onChange, normalize, className, disabled, ...props }: ChipsInputProps) {
  const [draft, setDraft] = useState("");

  function add(text: string) {
    const entries = text.split(SEPARATORS).map((entry) => (normalize ? normalize(entry) : entry.trim()));
    const next = [...new Set([...value, ...entries.filter(Boolean)])];
    if (next.length !== value.length) onChange(next);
    setDraft("");
  }

  return (
    <div
      className={cn(
        "border-input bg-background focus-within:border-ring focus-within:ring-ring/20 has-aria-invalid:border-destructive flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-1.5 py-1 shadow-xs focus-within:ring-4",
        disabled && "bg-muted opacity-60",
        className,
      )}
    >
      {value.map((entry) => (
        <span key={entry} className="bg-background flex h-6 max-w-full items-center gap-1 rounded-sm border pr-1 pl-2">
          <span className="truncate text-sm font-medium">{entry}</span>
          <button
            type="button"
            aria-label={`Remove ${entry}`}
            disabled={disabled}
            className="text-quaternary hover:text-foreground focus-visible:ring-ring/50 rounded-xs outline-none focus-visible:ring-2"
            onClick={() => {
              onChange(value.filter((other) => other !== entry));
            }}
          >
            <XClose className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <input
        {...props}
        disabled={disabled}
        value={draft}
        className="placeholder:text-placeholder h-6 min-w-20 flex-1 bg-transparent px-1.5 text-sm outline-none"
        onChange={(event) => {
          if (SEPARATORS.test(event.target.value)) add(event.target.value);
          else setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && draft.trim() !== "") {
            event.preventDefault();
            add(draft);
          }
          if (event.key === "Backspace" && draft === "") onChange(value.slice(0, -1));
        }}
        onBlur={(event) => {
          if (draft.trim() !== "") add(draft);
          props.onBlur?.(event);
        }}
      />
      {props["aria-invalid"] ? <InvalidMark className="mr-1" /> : null}
    </div>
  );
}
