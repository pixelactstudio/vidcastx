import type { ReactNode } from "react";
import { SearchLg } from "@untitledui/icons";

import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";
import { cn } from "@vidcastx/ui/lib/utils";

/*
 * The parts of the panel beside a player (transcript, chapters, summary), on the video page and on the
 * watch page.
 */

interface PanelTabsProps {
  tabs: readonly { value: string; label: string }[];
  /** On a phone, a segmented row across the width instead of the chips. */
  phoneSegments?: boolean;
}

export function PanelTabs({ tabs, phoneSegments = false }: PanelTabsProps) {
  return (
    <TabsList
      aria-label="What the video says"
      className={cn(
        "gap-1 shadow-none",
        phoneSegments && "max-md:bg-segment-track max-md:gap-0.5 max-md:rounded-lg max-md:p-0.5",
      )}
    >
      {tabs.map((tab) => (
        <TabsTrigger
          key={tab.value}
          value={tab.value}
          className={cn(
            "data-active:bg-accent h-9 items-center rounded-md border-0 px-3 pointer-coarse:pt-0",
            phoneSegments &&
              "max-md:data-active:bg-segment-thumb max-md:h-8 max-md:flex-1 max-md:data-active:shadow-xs",
          )}
        >
          {tab.label}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

interface PanelSearchProps {
  value: string;
  onChange: (value: string) => void;
  /** The one thing to do with the transcript, after the field. */
  children?: ReactNode;
  /** Keeps the field's box on a phone. */
  phoneBoxed?: boolean;
}

export function PanelSearch({ value, onChange, children, phoneBoxed = false }: PanelSearchProps) {
  return (
    <div className="flex items-center gap-2">
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Search transcript</span>
        <SearchLg
          aria-hidden
          className="text-icon pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          placeholder="Search transcript"
          value={value}
          className={cn(
            "border-transparent bg-transparent pl-8.5 shadow-none pointer-coarse:h-11",
            phoneBoxed && "max-md:border-input max-md:bg-background max-md:shadow-xs",
          )}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </label>
      {children}
    </div>
  );
}

/** What the panel says instead of a list. */
export function PanelMessage({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center md:px-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-foreground text-sm font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** The skeleton of a list of timed lines. */
export function PanelLines({ className, twoLines = false }: { className?: string; twoLines?: boolean }) {
  const widths = ["w-full", "w-4/5", "w-full", "w-3/4", "w-full", "w-2/3"];
  // Lines of a transcript mostly wrap, so their placeholders are two high and fill more of the panel.
  const rows = twoLines ? [...widths, ...widths.slice(0, 3)] : widths;
  return (
    <div role="status" aria-label="Loading" className={cn("flex flex-col gap-5 py-2 md:px-3", className)}>
      {rows.map((width, index) => (
        <div key={index} className="flex gap-3">
          <Skeleton className="h-3 w-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className={cn("h-3", width)} />
            {twoLines ? <Skeleton className={cn("h-3", index % 2 === 0 ? "w-3/5" : "w-2/5")} /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
