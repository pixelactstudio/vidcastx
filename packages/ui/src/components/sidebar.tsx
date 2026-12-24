"use client";

import * as React from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { Tooltip, TooltipContent, TooltipTrigger } from "@vidcastx/ui/components/tooltip";
import { cn } from "@vidcastx/ui/lib/utils";

/*
 * The navigation column: 256px, or a 64px rail of icons whose names show as tooltips. Which one is on screen is the
 * layout's choice (CSS breakpoints); the parts read `rail` from the column.
 */

const RailContext = React.createContext(false);

function useSidebarRail(): boolean {
  return React.use(RailContext);
}

function Sidebar({ rail = false, className, ...props }: React.ComponentProps<"div"> & { rail?: boolean }) {
  return (
    <RailContext value={rail}>
      <div
        data-slot="sidebar"
        data-rail={rail}
        className={cn(
          "group/sidebar bg-sidebar text-sidebar-foreground border-sidebar-border flex h-full flex-col border-r",
          rail ? "w-16" : "w-64",
          className,
        )}
        {...props}
      />
    </RailContext>
  );
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-header" className={cn("flex shrink-0 flex-col", className)} {...props} />;
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn("no-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-5", className)}
      {...props}
    />
  );
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("border-sidebar-border flex shrink-0 flex-col border-t p-3", className)}
      {...props}
    />
  );
}

/** A list of entries, with a heading that only screen readers hear on the rail. */
function SidebarGroup({ label, className, children, ...props }: React.ComponentProps<"ul"> & { label?: string }) {
  const rail = useSidebarRail();
  const headingId = React.useId();
  return (
    <div data-slot="sidebar-group" className="flex flex-col">
      {label ? (
        <p
          id={headingId}
          className={cn("text-quaternary flex h-6 items-center px-2 text-xs font-medium", rail && "sr-only")}
        >
          {label}
        </p>
      ) : null}
      <ul aria-labelledby={label ? headingId : undefined} className={cn("flex flex-col", className)} {...props}>
        {children}
      </ul>
    </div>
  );
}

/** One entry: an icon (its direct child `svg`), a name and, at the end, a count or a mark. */
function SidebarItem({
  icon,
  label,
  end,
  active = false,
  render,
  className,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    icon: React.ReactNode;
    label: string;
    end?: React.ReactNode;
    active?: boolean;
  }) {
  const rail = useSidebarRail();
  const element = useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        "aria-current": active ? "page" : undefined,
        className: cn(
          "text-secondary-foreground hover:bg-accent hover:text-foreground focus-visible:ring-sidebar-ring data-active:bg-sidebar-accent data-active:text-foreground [&>svg]:text-icon data-active:[&>svg]:text-sidebar-primary flex h-9 w-full items-center gap-3 rounded-sm px-2 text-left text-sm font-medium outline-none focus-visible:ring-2 pointer-coarse:h-11 [&>svg]:size-5 [&>svg]:shrink-0",
          rail && "justify-center px-0",
          className,
        ),
        children: (
          <>
            {icon}
            <span className={cn("min-w-0 flex-1 truncate", rail && "sr-only")}>{label}</span>
            {rail ? null : end}
          </>
        ),
      },
      props,
    ),
    state: { slot: "sidebar-item", active },
  });

  return (
    <li className="py-px">
      {rail ? (
        <Tooltip>
          <TooltipTrigger render={element} />
          <TooltipContent side="right">{label}</TooltipContent>
        </Tooltip>
      ) : (
        element
      )}
    </li>
  );
}

export { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarItem, useSidebarRail };
