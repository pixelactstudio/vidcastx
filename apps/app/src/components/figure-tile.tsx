import type { ComponentProps, ReactNode } from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { cn } from "@vidcastx/ui/lib/utils";

/** A number tile: its name, the number and one line about it. `render` takes a link and gives it a hover. */
export function FigureTile({
  label,
  figure,
  text,
  render,
  className,
  ...props
}: useRender.ComponentProps<"div"> &
  ComponentProps<"div"> & { label: ReactNode; figure: ReactNode; text?: ReactNode }) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        className: cn(
          "border-border flex min-w-0 flex-col gap-1 rounded-xl border p-5",
          render && "hover:bg-secondary focus-visible:ring-ring outline-none focus-visible:ring-2",
          className,
        ),
        children: (
          <>
            <span className="text-secondary-foreground text-sm font-medium">{label}</span>
            <span className="text-foreground text-2xl font-semibold tabular-nums">{figure}</span>
            {text ? <span className="text-muted-foreground text-sm">{text}</span> : null}
          </>
        ),
      },
      props,
    ),
  });
}
