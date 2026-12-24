import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";

import { cn } from "@vidcastx/ui/lib/utils";

/** Underlined tabs, for the parts of one page. Another view of the same data takes `SegmentedControl`. */
function Tabs({ className, orientation = "horizontal", ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn("group/tabs flex gap-6 data-horizontal:flex-col", className)}
      {...props}
    />
  );
}

/** A strip that scrolls sideways when the tabs do not fit, with a hairline under it. */
function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "no-scrollbar relative flex w-full min-w-0 shrink-0 gap-4 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)] group-data-vertical/tabs:w-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:shadow-none",
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "text-muted-foreground hover:text-secondary-foreground data-active:text-foreground data-active:border-sidebar-primary focus-visible:ring-ring inline-flex h-8 shrink-0 items-start justify-center gap-1.5 border-b-2 border-transparent text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 pointer-coarse:h-11 pointer-coarse:pt-2.5",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
