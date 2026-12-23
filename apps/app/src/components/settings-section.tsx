import type { ReactNode } from "react";
import { useId } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

/**
 * One part of a settings page: title and text in a 280px column, the fields beside it in 560px. Under 1280px
 * the title stands above the fields. A hairline separates it from the next.
 */
export function SettingsSection({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "border-border flex flex-col gap-5 border-b py-8 first:pt-0 last:border-b-0 xl:flex-row xl:gap-16",
        className,
      )}
    >
      <div className="flex flex-col gap-1 xl:w-70 xl:shrink-0">
        <h2 id={id} className="text-foreground text-base font-semibold">
          {title}
        </h2>
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      </div>
      <div className="flex w-full max-w-140 min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}
