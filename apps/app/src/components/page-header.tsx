import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PageCrumb } from "#app/lib/page-crumbs";
import { Breadcrumbs } from "#app/components/breadcrumbs";

interface PageHeaderProps {
  title: ReactNode;
  /** Beside the title. */
  badges?: ReactNode;
  description?: ReactNode;
  /** A row of facts under the title of a detail page: badges, views, dates. */
  facts?: ReactNode;
  /** Buttons, the primary one last. On a phone they take the full width; a menu trigger stays small. */
  actions?: ReactNode;
  /** A phone shows the actions somewhere else on the page. */
  actionsFromMd?: boolean;
  /** A detail page's way back, shown above the title and as the phone's back arrow. */
  crumbs?: readonly PageCrumb[];
}

/** The head of every page. */
export function PageHeader({
  title,
  badges,
  description,
  facts,
  actions,
  actionsFromMd = false,
  crumbs,
}: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-1">
      {crumbs ? <Breadcrumbs items={crumbs} className="mb-1" /> : null}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-foreground min-w-0 text-2xl font-semibold wrap-anywhere">{title}</h1>
          {badges}
        </div>
        {actions ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>:not([aria-haspopup])]:flex-1",
              actionsFromMd && "max-md:hidden",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      {facts ? (
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 pt-1 text-sm">{facts}</div>
      ) : null}
    </header>
  );
}
