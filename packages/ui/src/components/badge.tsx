import type { VariantProps } from "class-variance-authority";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";

import { cn } from "@vidcastx/ui/lib/utils";

const badgeVariants = cva(
  "group/badge focus-visible:ring-ring inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent font-medium whitespace-nowrap focus-visible:ring-2 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "border-utility-brand-200 bg-utility-brand-50 text-utility-brand-700",
        secondary: "border-utility-neutral-200 bg-utility-neutral-50 text-utility-neutral-700",
        success: "border-utility-green-200 bg-utility-green-50 text-utility-green-700",
        warning: "border-utility-yellow-200 bg-utility-yellow-50 text-utility-yellow-700",
        destructive: "border-utility-red-200 bg-utility-red-50 text-utility-red-700",
        // The kit's "modern" badge, used for tags.
        outline: "border-input bg-background text-secondary-foreground rounded-sm shadow-xs",
        ghost: "text-muted-foreground",
        link: "text-brand-secondary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-5.5 px-1.75 text-xs has-[>svg]:pl-1.25",
        md: "h-6 px-2.25 text-sm has-[>svg]:pl-1.75",
      },
    },
    compoundVariants: [{ variant: "outline", size: "default", className: "px-1.25 has-[>svg]:pl-1.25" }],
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  },
);

function Badge({
  className,
  variant = "secondary",
  size = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, size }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
