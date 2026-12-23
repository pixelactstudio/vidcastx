import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { DialogCancel } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { Thumbnail } from "#app/components/thumbnail";
import { useActiveOrg } from "#app/features/organizations";
import { pickableVideosQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { formatDuration } from "#app/lib/format";

interface AddVideosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Videos the playlist holds already: shown ticked and disabled. */
  existing: readonly string[];
  pending: boolean;
  onAdd: (videoIds: string[]) => void;
}

/** Picks ready videos to add to the end of a playlist, newest first. */
export function AddVideosDialog({ open, onOpenChange, existing, pending, onAdd }: AddVideosDialogProps) {
  const { id: orgId } = useActiveOrg();
  const videos = useQuery(pickableVideosQueryOptions(orgId, open));
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const held = new Set(existing);
  const needle = query.trim().toLowerCase();
  const shown = (videos.data ?? []).filter((video) => video.title.toLowerCase().includes(needle));

  const close = (next: boolean) => {
    if (!next) {
      setPicked([]);
      setQuery("");
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add videos</DialogTitle>
          <DialogDescription>Ready videos, newest first. They go to the end of the playlist.</DialogDescription>
        </DialogHeader>
        <InputGroup>
          <InputGroupAddon>
            <SearchLg />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Filter by title"
            placeholder="Filter by title"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </InputGroup>
        <div className="flex max-h-96 flex-col overflow-y-auto rounded-lg border">
          {videos.isPending ? <Skeleton className="h-24 w-full" /> : null}
          {videos.isLoadingError ? <ErrorState title="Could not load the videos" error={videos.error} /> : null}
          {videos.data && shown.length === 0 ? (
            <p className="text-muted-foreground p-4 text-sm">
              {needle ? `No ready videos match “${query.trim()}”` : "No ready videos yet."}
            </p>
          ) : null}
          {shown.map((video) => {
            const inPlaylist = held.has(video.id);
            const checked = inPlaylist || picked.includes(video.id);
            return (
              <div
                key={video.id}
                className="hover:bg-secondary has-data-checked:not-has-disabled:bg-brand-subtle flex items-center gap-3 border-b px-3 py-2 last:border-b-0"
              >
                <Checkbox
                  aria-label={`Add ${video.title}`}
                  checked={checked}
                  disabled={inPlaylist}
                  onCheckedChange={(next) => {
                    setPicked((current) =>
                      next ? [...current, video.id] : current.filter((pickedId) => pickedId !== video.id),
                    );
                  }}
                />
                <Thumbnail url={video.thumbnailUrl} className={cn("w-16", inPlaylist && "opacity-50")} />
                <span
                  className={cn("min-w-0 flex-1 truncate text-sm font-medium", inPlaylist && "text-muted-foreground")}
                >
                  {video.title}
                </span>
                <span className={cn("text-muted-foreground text-xs tabular-nums", !inPlaylist && "font-mono")}>
                  {inPlaylist ? "In playlist" : formatDuration(video.duration)}
                </span>
              </div>
            );
          })}
        </div>
        <DialogFooter className="items-center">
          <span className="text-muted-foreground mr-auto text-sm tabular-nums">{picked.length} selected</span>
          <DialogCancel />
          <Button
            disabled={picked.length === 0 || pending}
            onClick={() => {
              onAdd(picked);
              close(false);
            }}
          >
            {picked.length === 0
              ? "Add videos"
              : `Add ${String(picked.length)} ${picked.length === 1 ? "video" : "videos"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
