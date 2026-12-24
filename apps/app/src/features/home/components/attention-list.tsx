import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle, ChevronRight, Flag01, MessageTextSquare01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import type { HomeData } from "#app/features/home/api/home-queries";
import { IconTile } from "#app/components/icon-tile";
import { FailedVideoAction } from "#app/features/videos";
import { formatShortDate } from "#app/lib/format";

type Attention = NonNullable<HomeData["attention"]>;

/** A button on a wide screen; on a phone the whole row is the link and a chevron says so. */
const ROW_LINK = cn(
  buttonVariants({ variant: "outline" }),
  "max-md:text-icon max-md:h-auto max-md:border-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none max-md:after:absolute max-md:after:inset-0",
);

function RowLinkText({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="max-md:sr-only">{children}</span>
      <ChevronRight aria-hidden className="md:hidden" />
    </>
  );
}

function Row({
  icon,
  tone,
  title,
  description,
  end,
  className,
}: {
  icon: Icon;
  tone?: "error";
  title: ReactNode;
  description: ReactNode;
  end: ReactNode;
  className?: string;
}) {
  return (
    <li className={cn("border-border relative flex items-center gap-3 border-b py-3 last:border-b-0", className)}>
      <IconTile icon={icon} className={cn(tone === "error" && "text-destructive")} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium wrap-anywhere">{title}</p>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {end}
    </li>
  );
}

/** Failed videos: one row each from a tablet up, one row for all of them on a phone. */
function FailedRows({ failed }: { failed: Attention["failedVideos"] }) {
  const [first] = failed.items;
  if (!first) return null;
  const more = failed.count - failed.items.length;
  const others = failed.count - 1;
  return (
    <>
      {failed.items.map((video) => (
        <Row
          key={video.id}
          className="max-md:hidden"
          icon={AlertCircle}
          tone="error"
          title={
            <Link to="/videos/$videoId" params={{ videoId: video.id }} className="hover:underline">
              {video.title} failed
            </Link>
          }
          description={[video.failureReason, video.folder?.name, formatShortDate(video.createdAt)]
            .filter(Boolean)
            .join(" · ")}
          end={<FailedVideoAction video={{ ...video, canEdit: true }} />}
        />
      ))}
      {more > 0 ? (
        <li className="border-border border-b py-2 max-md:hidden">
          <Link to="/videos" search={{ status: "failed" }} className="text-brand-secondary text-sm font-semibold">
            {more.toLocaleString("en-US")} more failed
          </Link>
        </li>
      ) : null}
      <Row
        className="md:hidden"
        icon={AlertCircle}
        tone="error"
        title={`${failed.count.toLocaleString("en-US")} ${failed.count === 1 ? "video" : "videos"} failed`}
        description={
          others === 0
            ? first.title
            : `${first.title} and ${others === 1 ? "one" : others.toLocaleString("en-US")} more`
        }
        end={
          <Link
            to="/videos"
            search={{ status: "failed" }}
            aria-label="See the failed videos"
            className="text-icon after:absolute after:inset-0"
          >
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        }
      />
    </>
  );
}

function ReviewRow({ reviews }: { reviews: NonNullable<Attention["pendingReviews"]> }) {
  const [first] = reviews.items;
  if (reviews.count === 0 || !first) return null;
  const since = reviews.oldestRequestedAt ? formatShortDate(reviews.oldestRequestedAt) : null;
  const one = reviews.count === 1;
  return (
    <Row
      icon={CheckCircle}
      title={`${reviews.count.toLocaleString("en-US")} ${one ? "video waits" : "videos wait"} for your review`}
      description={
        since === null ? null : (
          <>
            <span className="max-md:hidden">
              {one ? "It has been waiting" : "The first one has been waiting"} since {since}
            </span>
            <span className="md:hidden">
              {one ? "Waiting" : "The first one"} since {since}
            </span>
          </>
        )
      }
      end={
        one ? (
          <Link to="/videos/$videoId" params={{ videoId: first.id }} className={ROW_LINK}>
            <RowLinkText>Review</RowLinkText>
          </Link>
        ) : (
          <Link to="/videos" search={{ review: "pending" }} className={ROW_LINK}>
            <RowLinkText>Review</RowLinkText>
          </Link>
        )
      }
    />
  );
}

/** The section while the day's data is on its way: three rows. */
export function AttentionSkeleton({ className }: { className?: string }) {
  return (
    <section className={cn("flex flex-col gap-1", className)}>
      <h2 className="text-foreground text-base font-semibold">Needs attention</h2>
      <div role="status" aria-label="Loading what needs attention">
        {["w-80", "w-70", "w-60"].map((width) => (
          <div key={width} className="border-border flex items-center gap-3 border-b py-3 last:border-b-0">
            <Skeleton className="size-10 rounded-md" />
            <div className="flex min-w-0 flex-col gap-2.5">
              <Skeleton className="h-2.5 w-52" />
              <Skeleton className={cn("h-2.5 max-w-full", width)} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** What waits for someone to do something about it, most urgent first. */
export function AttentionList({ attention, className }: { attention: Attention; className?: string }) {
  const { failedVideos, pendingReviews, openReports, unreadCaptions } = attention;
  return (
    <section className={cn("flex flex-col gap-1", className)}>
      <h2 className="text-foreground text-base font-semibold">Needs attention</h2>
      <ul aria-label="Needs attention">
        <FailedRows failed={failedVideos} />
        {pendingReviews ? <ReviewRow reviews={pendingReviews} /> : null}
        {openReports && openReports.count > 0 ? (
          <Row
            icon={Flag01}
            title={`${openReports.count.toLocaleString("en-US")} ${openReports.count === 1 ? "report is" : "reports are"} open`}
            description={
              <>
                <span className="max-md:hidden">Someone reported a video on its watch page</span>
                <span className="md:hidden">From the watch page</span>
              </>
            }
            end={
              <Link to="/reports" className={ROW_LINK}>
                <RowLinkText>Open reports</RowLinkText>
              </Link>
            }
          />
        ) : null}
        {unreadCaptions.count > 0 ? (
          <Row
            icon={MessageTextSquare01}
            title={`${unreadCaptions.count.toLocaleString("en-US")} ${unreadCaptions.count === 1 ? "video has" : "videos have"} captions nobody has read`}
            description={
              <>
                <span className="max-md:hidden">
                  Generated captions count as accessible once someone has checked them
                </span>
                <span className="md:hidden">Check them to count as accessible</span>
              </>
            }
            end={
              <Link to="/videos" search={{ access: "unreviewed-captions" }} className={ROW_LINK}>
                <RowLinkText>Check captions</RowLinkText>
              </Link>
            }
          />
        ) : null}
      </ul>
    </section>
  );
}
