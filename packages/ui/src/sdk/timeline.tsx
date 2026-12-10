import type { ComponentProps } from "react";
import {
  TimelineConnector as TimelineConnectorPrimitive,
  TimelineDescription as TimelineDescriptionPrimitive,
  TimelineItem as TimelineItemPrimitive,
  TimelineMarker as TimelineMarkerPrimitive,
  Timeline as TimelinePrimitive,
  TimelineTime as TimelineTimePrimitive,
  TimelineTitle as TimelineTitlePrimitive,
} from "@ui-sdk/react/timeline";

import { cn } from "@vidcastx/ui/lib/utils";

/* Styled parts of the UI SDK Timeline: a dated list of events with arrow keys between them. */

function Timeline({ className, ...props }: ComponentProps<typeof TimelinePrimitive>) {
  return <TimelinePrimitive className={cn("flex flex-col outline-none", className)} {...props} />;
}

function TimelineItem({ className, ...props }: ComponentProps<typeof TimelineItemPrimitive>) {
  return (
    <TimelineItemPrimitive
      className={cn(
        "focus-visible:ring-ring/50 relative grid grid-cols-[1rem_1fr] gap-x-3 pb-5 outline-none last:pb-0 focus-visible:ring-1",
        className,
      )}
      {...props}
    />
  );
}

function TimelineMarker({ className, ...props }: ComponentProps<typeof TimelineMarkerPrimitive>) {
  return (
    <TimelineMarkerPrimitive
      className={cn(
        "border-muted-foreground/40 bg-background data-complete:border-primary data-complete:bg-primary data-current:border-primary data-current:ring-primary/20 col-start-1 row-start-1 mt-0.5 size-3 justify-self-center rounded-full border-2 data-current:ring-4",
        className,
      )}
      {...props}
    />
  );
}

function TimelineConnector({ className, ...props }: ComponentProps<typeof TimelineConnectorPrimitive>) {
  return (
    <TimelineConnectorPrimitive
      className={cn(
        "bg-border data-complete:bg-primary/50 absolute top-4.5 bottom-0.5 left-[calc(0.5rem-0.5px)] w-px in-data-last:hidden",
        className,
      )}
      {...props}
    />
  );
}

function TimelineTitle({ className, ...props }: ComponentProps<typeof TimelineTitlePrimitive>) {
  return (
    <TimelineTitlePrimitive
      className={cn("data-upcoming:text-muted-foreground col-start-2 text-xs leading-4 font-medium", className)}
      {...props}
    />
  );
}

function TimelineTime({ className, ...props }: ComponentProps<typeof TimelineTimePrimitive>) {
  return (
    <TimelineTimePrimitive
      className={cn("text-muted-foreground col-start-2 text-[11px] tabular-nums", className)}
      {...props}
    />
  );
}

function TimelineDescription({ className, ...props }: ComponentProps<typeof TimelineDescriptionPrimitive>) {
  return (
    <TimelineDescriptionPrimitive
      className={cn("text-muted-foreground col-start-2 mt-0.5 text-xs", className)}
      {...props}
    />
  );
}

export { Timeline, TimelineConnector, TimelineDescription, TimelineItem, TimelineMarker, TimelineTime, TimelineTitle };
