import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PageCrumb } from "#app/lib/page-crumbs";
import { Breadcrumbs } from "#app/components/breadcrumbs";

interface PageHeaderProps {
  title: ReactNode;
  /** A long title wraps, as a video's does. Others are cut with "…" from a tablet up; a phone always wraps. */
  wrapTitle?: boolean;
  /** Beside the title. */
  badges?: ReactNode;
  description?: ReactNode;
  /** A row of facts under the title of a detail page: badges, views, dates. */
  facts?: ReactNode;
  /** Buttons, the primary one last. On a phone they take the full width, 44px high; a menu trigger stays small. */
  actions?: ReactNode;
  /** A phone shows the actions somewhere else on the page. */
  actionsFromMd?: boolean;
  /** One small button that stays beside the title on a phone too. */
  inlineActions?: boolean;
  /** A detail page's way back, shown above the title and as the phone's back arrow. */
  crumbs?: readonly PageCrumb[];
  /** A list page of the settings: its toolbar, tabs or table starts 20px under the head, 16px on a phone. */
  tight?: boolean;
}

/** The head of every page. */
export function PageHeader({
  title,
  wrapTitle = false,
  badges,
  description,
  facts,
  actions,
  actionsFromMd = false,
  inlineActions = false,
  crumbs,
  tight = false,
}: PageHeaderProps) {
  return (
    // The shell spaces a page's parts 24px apart, 32px from a desktop up.
    <header className={cn("flex flex-col gap-1", tight && "-mb-2 md:-mb-1 lg:-mb-3")}>
      {crumbs ? <Breadcrumbs items={crumbs} /> : null}
      {/* On a phone the buttons follow the description and the facts: the row lets them out to be ordered last. */}
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-x-4 gap-y-3",
          !inlineActions && "max-md:contents",
        )}
      >
        {/* Grows, so a long title gives way to the actions; under 15rem they drop below it. */}
        <div
          className={cn(
            "flex min-h-9 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 md:grow md:basis-60",
            !wrapTitle && "md:flex-nowrap",
          )}
        >
          <h1
            title={!wrapTitle && typeof title === "string" ? title : undefined}
            className={cn("text-foreground min-w-0 text-2xl font-semibold wrap-anywhere", !wrapTitle && "md:truncate")}
          >
            {title}
          </h1>
          {badges}
        </div>
        {actions ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              !inlineActions &&
                "max-md:order-last max-md:mt-3 max-md:w-full max-md:[&>:not([aria-haspopup])]:h-11 max-md:[&>:not([aria-haspopup])]:flex-1 max-md:[&>:not([aria-haspopup])]:text-base",
              actionsFromMd && "max-md:hidden",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {/* A `div`: a description still loading is a skeleton, which a `p` cannot hold. */}
      {description ? <div className="text-muted-foreground text-sm">{description}</div> : null}
      {facts ? <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">{facts}</div> : null}
    </header>
  );
}
