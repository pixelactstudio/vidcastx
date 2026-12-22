"use client";

import * as React from "react";

import { cn } from "@vidcastx/ui/lib/utils";

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    // The rows' highlight reaches 12px past the content on both sides, so the table is that much wider.
    <div data-slot="table-container" className="relative -mx-3 overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full caption-bottom border-separate border-spacing-0 text-sm", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn(className)} {...props} />;
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  // Selected rows that touch are one block.
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "[&>tr[data-state=selected]+tr[data-state=selected]>td]:rounded-t-none [&>tr[data-state=selected]:has(+tr[data-state=selected])>td]:rounded-b-none",
        className,
      )}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("font-medium", className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "group/row transition-colors",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-muted-foreground after:bg-border aria-[sort=ascending]:text-foreground aria-[sort=descending]:text-foreground relative h-10 px-3 text-left align-middle text-xs font-medium whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-px first:after:left-3 last:after:right-3 [&:has([role=checkbox])]:w-11 [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        // The line stays inside the content; the highlight behind it does not.
        "text-secondary-foreground after:bg-border group-hover/row:bg-selected/40 group-data-[state=selected]/row:bg-selected/70 relative h-14 px-3 py-2 align-middle whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-px first:rounded-l-md first:after:left-3 last:rounded-r-md last:after:right-3 [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption data-slot="table-caption" className={cn("text-muted-foreground mt-4 text-sm", className)} {...props} />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
