import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { DotsVertical, MessageTextSquare01, PlayCircle } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Column } from "#app/components/data-table";
import type { AccessibilityVideo } from "#app/features/accessibility/api/accessibility-queries";
import { DataTable } from "#app/components/data-table";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { Thumbnail } from "#app/components/thumbnail";
import {
  accessibilityVideosQueryOptions,
  useGenerateCaptions,
} from "#app/features/accessibility/api/accessibility-queries";
import { audioDescriptionLabel, CAPTIONS_LABELS, missingText } from "#app/features/accessibility/utils/missing";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";

/** How many the page lists; a phone shows fewer. The rest are on the All videos page. */
const SHOWN = 7;
const SHOWN_ON_PHONE = 5;

/** Only a video without captions has something to do from here. */
function RowMenu({ video }: { video: AccessibilityVideo }) {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const generate = useGenerateCaptions(orgId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${video.title}`} />}>
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            void navigate({ to: "/videos/$videoId", params: { videoId: video.id } });
          }}
        >
          <PlayCircle />
          Open video
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={generate.isPending}
          onClick={() => {
            generate.mutate(video.id);
          }}
        >
          <MessageTextSquare01 />
          Generate captions
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function VideoLink({ video, className }: { video: AccessibilityVideo; className?: string }) {
  return (
    <Link to="/videos/$videoId" params={{ videoId: video.id }} className={className}>
      {video.title}
    </Link>
  );
}

const done = (isDone: boolean) => (isDone ? "text-muted-foreground" : "text-foreground");

function columns(canEdit: boolean): Column<AccessibilityVideo>[] {
  return [
    {
      key: "video",
      header: "Video",
      className: "w-full max-w-0",
      cell: (video) => (
        <span className="flex min-w-0 items-center gap-3">
          <Thumbnail url={video.thumbnailUrl} />
          <VideoLink
            video={video}
            className="text-foreground focus-visible:ring-ring truncate rounded-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
          />
        </span>
      ),
    },
    {
      key: "captions",
      header: "Captions",
      className: "lg:w-40 lg:min-w-40",
      cell: (video) => <span className={done(video.captions === "reviewed")}>{CAPTIONS_LABELS[video.captions]}</span>,
    },
    {
      key: "audio-description",
      header: "Audio description",
      className: "lg:w-40 lg:min-w-40",
      cell: (video) => (
        <span className={done(video.audioDescription !== null)}>{audioDescriptionLabel(video.audioDescription)}</span>
      ),
    },
    {
      key: "views",
      header: "Views",
      className: "text-right",
      cell: (video) => video.views.toLocaleString("en-US"),
    },
    ...(canEdit
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            cell: (video: AccessibilityVideo) => (video.captions === "none" ? <RowMenu video={video} /> : null),
          },
        ]
      : []),
  ];
}

/** The most viewed videos that are not yet accessible. */
export function NotYetAccessible({ count }: { count: number }) {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const list = useQuery(accessibilityVideosQueryOptions(orgId, "attention", 1, { sort: "views", limit: SHOWN }));
  const videos = list.data?.videos ?? [];
  const seeAll = (className: string) => (
    <Link
      to="/videos"
      search={{ access: "incomplete", status: "ready" }}
      className={cn(buttonVariants({ variant: "outline", className: `pointer-coarse:h-11 ${className}` }))}
    >
      See all {count.toLocaleString("en-US")}
    </Link>
  );

  return (
    <Section
      title="Not yet accessible"
      count={count}
      description="Most viewed first."
      actions={seeAll("max-md:hidden")}
    >
      {list.isLoadingError ? (
        <ErrorState
          title="Could not load the videos"
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : (
        <DataTable
          label="Not yet accessible"
          columns={columns(canEdit)}
          rows={videos}
          rowKey={(video) => video.id}
          loading={list.isPending ? SHOWN_ON_PHONE : undefined}
          phone={(video) => (
            <ListRow
              key={video.id}
              className={videos.indexOf(video) < SHOWN_ON_PHONE ? undefined : "hidden"}
              lead={<Thumbnail url={video.thumbnailUrl} />}
              title={<VideoLink video={video} />}
              description={missingText(video)}
              end={canEdit && video.captions === "none" ? <RowMenu video={video} /> : null}
            />
          )}
        />
      )}
      {seeAll("md:hidden")}
    </Section>
  );
}
