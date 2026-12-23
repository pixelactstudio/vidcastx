import { Link } from "@tanstack/react-router";
import { Film01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { Breadcrumbs } from "#app/components/breadcrumbs";
import { usePageCrumbs } from "#app/lib/page-crumbs";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { panelPlacement } from "#app/features/videos/utils/panel-placement";
import { VIDEO_TAB_LABELS, VIDEO_TABS } from "#app/features/videos/utils/video-tabs";
import { ApiError } from "#app/lib/api-error";

const FACT_WIDTHS = ["w-16", "w-12", "w-24", "w-20", "w-28"];
const PANEL_NAMES = ["Transcript", "Chapters", "Summary"];
const LINE_WIDTHS = ["w-full", "w-11/12", "w-full", "w-10/12", "w-full", "w-11/12"];
/** More rows than the panel holds; the rest is clipped. */
const PANEL_LINES = [...LINE_WIDTHS, ...LINE_WIDTHS];

/** A tab's name while its page is still coming: the same place, nothing to press. */
function StillTab({ label, open, className }: { label: string; open: boolean; className?: string }) {
  return (
    <span
      className={cn("shrink-0 text-sm font-semibold", open ? "text-foreground" : "text-muted-foreground", className)}
    >
      {label}
    </span>
  );
}

/** A phone's way back until the video says which folder it is in. */
const LOADING_CRUMBS = [{ label: "Library", to: "/library" }] as const;

/** The page while it loads, with the measures of the loaded one. */
export function VideoPageLoading() {
  usePageCrumbs(LOADING_CRUMBS);
  return (
    <div role="status" aria-label="Loading the video" className="flex flex-col gap-5">
      <div aria-hidden className="flex flex-col gap-4 max-md:order-2 max-md:gap-2">
        <Skeleton className="mt-1.5 h-2.5 w-45 max-md:hidden" />
        <Skeleton className="h-6 w-80" />
        <Skeleton className="mb-1 h-2.5 w-65" />
      </div>
      <div
        aria-hidden
        className="max-xl:contents xl:grid xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:grid-rows-[auto_1fr] xl:gap-x-6 xl:gap-y-5"
      >
        <Skeleton className="aspect-video w-full rounded-xl max-md:order-first max-md:-mx-4 max-md:-mt-5 max-md:w-[calc(100%+2rem)] max-md:max-w-none max-md:rounded-none xl:col-start-1" />
        <div className="flex min-w-0 flex-col gap-5 max-md:order-3 xl:col-start-1">
          <div className="flex h-8 gap-4 overflow-hidden shadow-[inset_0_-1px_0_var(--border)] md:gap-5">
            {VIDEO_TABS.map((tab) => (
              <StillTab
                key={tab}
                label={VIDEO_TAB_LABELS[tab]}
                open={tab === "details"}
                className={cn(
                  tab === "details" && "border-sidebar-primary border-b-2",
                  tab === "transcript" && "xl:hidden",
                )}
              />
            ))}
          </div>
          <Skeleton className="mt-1 h-3.5 w-45" />
          <div className="mt-1 flex flex-col gap-2.5">
            <Skeleton className="h-2.5 w-10/12" />
            <Skeleton className="h-2.5 w-7/12" />
          </div>
          <div className="mt-2 flex flex-col gap-5.5">
            {FACT_WIDTHS.map((width) => (
              <div key={width} className="flex gap-12">
                <Skeleton className="h-2.5 w-22" />
                <Skeleton className={cn("h-2.5", width)} />
              </div>
            ))}
          </div>
        </div>
        <div className={cn(panelPlacement(true), "max-xl:hidden")}>
          <div className="border-border flex gap-1 border-b p-3 pb-0.5">
            {PANEL_NAMES.map((name, index) => (
              <StillTab
                key={name}
                label={name}
                open={index === 0}
                className={cn("flex h-9 items-center rounded-md px-3", index === 0 && "bg-accent")}
              />
            ))}
          </div>
          <div className="flex h-0 grow flex-col gap-6 overflow-hidden p-6 pt-4.5">
            {PANEL_LINES.map((width, index) => (
              <div key={index} className="flex shrink-0 gap-4">
                <Skeleton className="h-2.5 w-8" />
                <div className="flex flex-1 flex-col gap-2.5">
                  <Skeleton className={cn("h-2.5", width)} />
                  <Skeleton className="h-2.5 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A video that is not there, is in a folder someone may not open, or could not be asked for. */
export function VideoPageFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: "Library", to: "/library" }]} />
      {error instanceof ApiError && error.status === 404 ? (
        <EmptyState
          icon={Film01}
          title="Video not found"
          description="It may have been deleted, or it is in a folder you cannot open. Ask an owner or admin if you think you should see it."
        >
          <Link to="/library" className={cn(buttonVariants({ variant: "outline" }))}>
            Open the library
          </Link>
        </EmptyState>
      ) : (
        <ErrorState
          title="The video could not be loaded"
          description="The server did not answer. Your video is safe."
          error={error}
          onRetry={onRetry}
        />
      )}
    </div>
  );
}
