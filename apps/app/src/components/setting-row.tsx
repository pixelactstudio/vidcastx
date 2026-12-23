import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

/** A setting with its control at the right: a switch, a select or a button. Label the control with the title. */
export function SettingRow({
  title,
  description,
  htmlFor,
  children,
  align = "start",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** The control's id, so its title names it. */
  htmlFor?: string;
  /** The control; none for something only said. */
  children?: ReactNode;
  align?: "start" | "center";
  className?: string;
}) {
  const Title = htmlFor ? "label" : "p";
  return (
    <div className={cn("flex justify-between gap-6", align === "center" ? "items-center" : "items-start", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Title htmlFor={htmlFor} className="text-foreground text-sm font-medium">
          {title}
        </Title>
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
