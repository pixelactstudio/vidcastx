import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

interface ViewerMessageProps {
  icon: Icon;
  title: string;
  description: string;
  /** The one thing that helps: a form or a button. */
  children?: ReactNode;
  /** Inside an embed: centred in the frame, and without the icon when the frame is low. */
  framed?: boolean;
}

/** What a viewer reads instead of the film: a gate, or why there is nothing to play. */
export function ViewerMessage({ icon: Icon, title, description, children, framed = false }: ViewerMessageProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex w-full flex-col items-center text-center",
        framed ? "m-auto px-4 py-3" : "px-6 pt-16 pb-8 md:pt-40",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "border-border-raised bg-raised text-secondary-foreground mb-5 flex size-12 shrink-0 items-center justify-center rounded-lg border shadow-xs",
          framed && "[@media(max-height:359px)]:hidden",
        )}
      >
        <Icon className="size-6" />
      </span>
      <h1
        className={cn(
          "max-w-120 font-semibold text-balance",
          framed ? "text-2xl [@media(max-height:359px)]:text-base" : "text-xl md:text-2xl",
        )}
      >
        {title}
      </h1>
      <p
        className={cn(
          "text-muted-foreground mt-1 max-w-100 text-balance",
          framed
            ? "text-sm [@media(max-height:359px)]:mt-0 [@media(max-height:359px)]:max-w-70 [@media(max-height:359px)]:text-xs"
            : "text-base md:text-sm",
        )}
      >
        {description}
      </p>
      {children ? (
        <div
          className={cn(
            "flex w-full max-w-90 flex-col items-center",
            framed ? "mt-6 [@media(max-height:359px)]:mt-3 [@media(max-height:359px)]:max-w-80" : "mt-6",
          )}
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
