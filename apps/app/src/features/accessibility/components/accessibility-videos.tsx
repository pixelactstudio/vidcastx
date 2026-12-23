import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckCircle, XCircle } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type {
  AccessibilityFilter,
  AccessibilityReport,
  AccessibilityVideo,
} from "#app/features/accessibility/api/accessibility-queries";
import { ErrorState } from "#app/components/error-state";
import {
  accessibilityVideosQueryOptions,
  useGenerateCaptions,
} from "#app/features/accessibility/api/accessibility-queries";
import { Pager } from "#app/features/library";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";

function CaptionsBadge({ video }: { video: AccessibilityVideo }) {
  if (video.captions === "none") return <Badge variant="destructive">No captions</Badge>;
  if (video.captions === "auto") return <Badge variant="warning">Generated · not reviewed</Badge>;
  return (
    <Badge variant="success">
      Reviewed · {video.languages} {video.languages === 1 ? "language" : "languages"}
    </Badge>
  );
}

function VideoRow({ video }: { video: AccessibilityVideo }) {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const generate = useGenerateCaptions(orgId);
  const page = { to: "/videos/$videoId", params: { videoId: video.id } } as const;
  return (
    <TableRow>
      <TableCell>
        <Link {...page} className="flex items-center gap-3 font-medium underline-offset-4 hover:underline">
          <span aria-hidden className="bg-media-placeholder block h-10 w-18 shrink-0 overflow-hidden rounded-md">
            {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" className="size-full object-cover" /> : null}
          </span>
          <span className="max-w-72 truncate">{video.title}</span>
        </Link>
      </TableCell>
      <TableCell>
        <CaptionsBadge video={video} />
      </TableCell>
      <TableCell>
        {video.transcript ? (
          <CheckCircle className="text-success size-4" aria-label="Has a transcript" />
        ) : (
          <XCircle className="text-muted-foreground size-4" aria-label="No transcript" />
        )}
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        {video.audioDescription === null ? "Not stated" : "Stated"}
      </TableCell>
      <TableCell className="text-right">
        {video.captions === "none" && canEdit ? (
          <Button
            variant="outline"
            size="sm"
            disabled={generate.isPending}
            onClick={() => {
              generate.mutate(video.id);
            }}
          >
            Generate captions
          </Button>
        ) : (
          <Link
            {...page}
            className={buttonVariants({ variant: video.captions === "auto" ? "outline" : "ghost", size: "sm" })}
          >
            {video.captions === "auto" ? "Review captions" : "Open"}
          </Link>
        )}
      </TableCell>
    </TableRow>
  );
}

/** The videos behind the report's numbers, a tab per thing to fix. */
export function AccessibilityVideos({ report }: { report: AccessibilityReport }) {
  const { id: orgId } = useActiveOrg();
  const [{ filter, page }, setShown] = useState<{ filter: AccessibilityFilter; page: number }>({
    filter: "attention",
    page: 1,
  });
  const list = useQuery(accessibilityVideosQueryOptions(orgId, filter, page));
  const options = [
    { value: "attention", label: `Needs attention · ${String(report.total - report.complete)}` },
    { value: "unreviewed", label: `Not reviewed · ${String(report.captions.auto)}` },
    { value: "no-captions", label: `No captions · ${String(report.captions.none)}` },
    { value: "all", label: `All · ${String(report.total)}` },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <SegmentedControl<AccessibilityFilter>
          aria-label="Videos"
          value={filter}
          onValueChange={(next) => {
            setShown({ filter: next, page: 1 });
          }}
          options={options}
        />
      </div>
      {list.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {list.isError ? (
        <ErrorState
          title="Could not load the videos"
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : null}
      {list.data ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          {list.data.videos.length === 0 ? (
            <p className="text-muted-foreground p-4 text-sm">No videos here.</p>
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Video</TableHead>
                  <TableHead>Captions</TableHead>
                  <TableHead>Transcript</TableHead>
                  <TableHead>Audio description</TableHead>
                  <TableHead className="w-0">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.videos.map((video) => (
                  <VideoRow key={video.id} video={video} />
                ))}
              </TableBody>
            </Table>
          )}
          {list.data.total > list.data.pageSize ? (
            <Pager
              className="border-t"
              page={page}
              limit={list.data.pageSize}
              total={list.data.total}
              onPageChange={(next) => {
                setShown({ filter, page: next });
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
