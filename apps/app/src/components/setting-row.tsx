import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

/** A setting with its control at the right: a switch, a select or a button. Label the control with the title. */
export function SettingRow({
  title,
  description,
  htmlFor,
  children,
  align = "start",
  stacked = false,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** The control's id, so its title names it. */
  htmlFor?: string;
  /** The control; none for something only said. */
  children?: ReactNode;
  align?: "start" | "center";
  /** On a phone: the title, the control under it across the width, then the description. */
  stacked?: boolean;
  className?: string;
}) {
  const Title = htmlFor ? "label" : "p";
  return (
    <div
      className={cn(
        "flex justify-between gap-6",
        align === "center" ? "items-center" : "items-start",
        stacked && "max-md:flex-col max-md:items-stretch max-md:gap-1.5",
        className,
      )}
    >
      <div className={cn("flex min-w-0 flex-col gap-0.5", stacked && "max-md:contents")}>
        <Title htmlFor={htmlFor} className="text-foreground text-sm font-medium">
          {title}
        </Title>
        {description ? (
          <p className={cn("text-muted-foreground text-sm", stacked && "max-md:order-last max-md:text-xs")}>
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
