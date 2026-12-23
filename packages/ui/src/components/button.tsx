import type { VariantProps } from "class-variance-authority";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva } from "class-variance-authority";

import { cn } from "@vidcastx/ui/lib/utils";

/** The inner edge of a filled button: a darker rim and a 2px shade at the foot. */
const FILLED = "border-edge shadow-(--elevation-button)";

// Icons hang 2px into the padding and the gap, as the kit's 2px text padding does.
// Icon buttons are smaller than a finger: on touch screens their target reaches past their edge to 44px.
const TOUCH = "relative pointer-coarse:after:absolute";

const variants = cva(
  "group/button focus-visible:ring-ring focus-visible:ring-offset-background inline-flex shrink-0 items-center justify-center rounded-md border border-transparent text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: cn(FILLED, "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed"),
        outline:
          "border-input bg-raised text-secondary-foreground shadow-xs hover:bg-accent hover:text-foreground active:bg-muted aria-expanded:bg-accent aria-expanded:text-foreground [&_svg:not([class*='text-'])]:text-icon hover:[&_svg:not([class*='text-'])]:text-muted-foreground",
        ghost:
          "text-muted-foreground hover:bg-accent hover:text-secondary-foreground active:bg-muted aria-expanded:bg-accent aria-expanded:text-secondary-foreground [&_svg:not([class*='text-'])]:text-icon hover:[&_svg:not([class*='text-'])]:text-muted-foreground",
        destructive: cn(
          FILLED,
          "bg-destructive-solid focus-visible:ring-invalid hover:bg-destructive-hover active:bg-destructive-pressed text-white",
        ),
        "destructive-outline":
          "border-invalid bg-background text-destructive shadow-xs hover:bg-utility-red-50 focus-visible:ring-invalid",
        link: "text-brand-secondary h-auto! gap-1 px-0.5! underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 gap-2 px-3.25 [&>svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-5",
        sm: "h-9 gap-2 px-3.25 [&>svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-5",
        xs: cn(
          TOUCH,
          "h-8 gap-2 px-2.75 pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5 [&>svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-4",
        ),
        lg: "h-11 gap-2.5 px-4.25 text-base [&>svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-5",
        icon: cn(TOUCH, "size-9 pointer-coarse:after:-inset-1 [&_svg:not([class*='size-'])]:size-5"),
        "icon-xs": cn(TOUCH, "size-7 rounded-sm pointer-coarse:after:-inset-2 [&_svg:not([class*='size-'])]:size-4"),
        "icon-sm": cn(TOUCH, "size-8 rounded-sm pointer-coarse:after:-inset-1.5 [&_svg:not([class*='size-'])]:size-5"),
        "icon-lg": "size-11 [&_svg:not([class*='size-'])]:size-5",
      },
    },
    // A ghost icon button is the kit's "utility" button: the icon alone, grey.
    compoundVariants: [
      {
        variant: "ghost",
        size: ["icon", "icon-xs", "icon-sm", "icon-lg"],
        className: "text-icon hover:text-muted-foreground aria-expanded:text-muted-foreground",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** `cva` only joins classes. Merged, so a variant's border or colour beats the base class for every caller. */
function buttonVariants(props?: Parameters<typeof variants>[0]): string {
  return cn(variants(props));
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof variants>) {
  return <ButtonPrimitive data-slot="button" className={buttonVariants({ variant, size, className })} {...props} />;
}

export { Button, buttonVariants };
