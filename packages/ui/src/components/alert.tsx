import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import { cva } from "class-variance-authority";

import { cn } from "@vidcastx/ui/lib/utils";

/*
 * The kit's Notice: something is the case. An icon, a title, a text and one action, each optional.
 * `shape="bar"` spans the page under the top bar.
 */
const alertVariants = cva(
  "group/alert text-secondary-foreground grid w-full items-center gap-y-0.5 py-2.75 text-left text-sm has-[>[data-slot=alert-action]]:grid-cols-[minmax(0,1fr)_auto] has-[>svg]:grid-cols-[auto_minmax(0,1fr)] has-[>svg]:has-[>[data-slot=alert-action]]:grid-cols-[auto_minmax(0,1fr)_auto] has-[>svg]:gap-x-3 has-[>[data-slot=alert-action]]:gap-x-3 [&>svg]:row-span-2 [&>svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-secondary border-border [&>svg]:text-icon",
        success: "bg-utility-green-50 border-utility-green-200 [&>svg]:text-success",
        warning: "bg-utility-yellow-50 border-utility-yellow-200 [&>svg]:text-warning",
        destructive: "bg-utility-red-50 border-utility-red-200 [&>svg]:text-destructive",
      },
      shape: {
        block: "rounded-md border pr-2.75 pl-3.75",
        bar: "border-b px-4 md:px-8",
      },
    },
    defaultVariants: { variant: "default", shape: "block" },
  },
);

function Alert({
  className,
  variant,
  shape,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant, shape }), className)} {...props} />;
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn("text-foreground min-w-0 font-semibold [&_a]:underline [&_a]:underline-offset-3", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-secondary-foreground min-w-0 text-sm group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-2",
        className,
      )}
      {...props}
    />
  );
}

/** The action at the right: one `xs` outline button, a close button, or both. */
function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 flex items-center gap-1 self-center justify-self-end group-has-[>svg]/alert:col-start-3",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
