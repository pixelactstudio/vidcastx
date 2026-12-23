import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Film, Search, Sparkles } from "lucide-react";

import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@vidcastx/ui/components/command";
import { Kbd } from "@vidcastx/ui/components/kbd";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { searchQueryOptions } from "#app/features/search";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";
import { navGroupsFor } from "#app/features/shell/constants/nav-items";
import { shortcutHint } from "#app/features/shell/utils/shortcuts";
import { videoQueryOptions, VideoThumbnail } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";
import { useDebouncedValue } from "#app/lib/use-debounced-value";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: CreateActions;
}

/**
 * The "Search videos for …" item's value. It stays the same while the query changes: cmdk scores an item's
 * new value only after it has filtered, so a value made from the query trails it by a keystroke and never matches.
 */
const SEARCH_VIDEOS = "search-videos";
/** Values of results the API found: they match by definition, whatever their text. */
const HIT_PREFIX = "hit:";

const SEARCH_DEBOUNCE_MS = 250;
const MIN_SEARCH_LENGTH = 3;
const HITS_PER_GROUP = 3;

/** An item matches when its label holds every word typed; the video search and its results always match. */
function filterCommands(value: string, search: string, keywords?: string[]): number {
  if (value.startsWith(HIT_PREFIX)) return 1;
  if (value === SEARCH_VIDEOS) return 0.01;
  const label = [value, ...(keywords ?? [])].join(" ").toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => label.includes(word)) ? 1 : 0;
}

function Shortcut({ label }: { label: string }) {
  const hint = shortcutHint(label);
  return hint ? (
    <CommandShortcut className="tracking-normal">
      <Kbd>{hint}</Kbd>
    </CommandShortcut>
  ) : null;
}

/** A video the search found, with its poster from the (cached) video itself. */
function HitItem({
  value,
  videoId,
  title,
  detail,
  end,
  onSelect,
}: {
  value: string;
  videoId: string;
  title: string;
  detail?: ReactNode;
  end?: ReactNode;
  onSelect: () => void;
}) {
  const { id: orgId } = useActiveOrg();
  const video = useQuery(videoQueryOptions(orgId, videoId)).data;
  return (
    <CommandItem value={value} data-video={videoId} onSelect={onSelect}>
      {video?.thumbnailUrl ? (
        <VideoThumbnail url={video.thumbnailUrl} className="w-12 rounded-sm" />
      ) : (
        <span className="bg-media-placeholder flex aspect-video w-12 shrink-0 items-center justify-center rounded-sm">
          <Film />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        <span className="text-muted-foreground truncate text-xs font-normal">
          {detail ?? (video ? formatDuration(video.duration) : null)}
        </span>
      </span>
      {end}
    </CommandItem>
  );
}

/** ⌘K: jump to any page, start something new, or open a video by its name or by what is said in it. */
export function CommandPalette({ open, onOpenChange, actions }: CommandPaletteProps) {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const router = useRouter();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const trimmed = query.trim();
  const searched = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const search = useQuery({
    ...searchQueryOptions(orgId, searched),
    enabled: open && searched.length >= MIN_SEARCH_LENGTH,
    placeholderData: undefined,
    retry: false,
  });
  const hits = searched.length >= MIN_SEARCH_LENGTH && trimmed ? (search.data?.results ?? []) : [];
  const titled = hits.filter((hit) => hit.snippet === null && hit.chapter === null).slice(0, HITS_PER_GROUP);
  const mentions = hits.filter((hit) => hit.snippet !== null).slice(0, HITS_PER_GROUP);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function run(action: () => void) {
    onOpenChange(false);
    action();
  }

  /** ⌘↵ opens the highlighted video in a new tab; anything else runs as usual. */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    const videoId = event.currentTarget.querySelector<HTMLElement>("[data-selected=true][data-video]")?.dataset.video;
    if (!videoId) return;
    event.preventDefault();
    onOpenChange(false);
    const { href } = router.buildLocation({ to: "/videos/$videoId", params: { videoId } });
    window.open(href, "_blank", "noopener");
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Go to a page, start something new or search your videos."
      className="sm:max-w-xl"
    >
      <Command filter={filterCommands} onKeyDown={onKeyDown}>
        <CommandInput
          placeholder="Search pages and actions, or type to search videos…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList className="max-h-96">
          {titled.length > 0 ? (
            <CommandGroup heading="Videos">
              {titled.map((hit) => (
                <HitItem
                  key={hit.videoId}
                  value={`${HIT_PREFIX}title:${hit.videoId}`}
                  videoId={hit.videoId}
                  title={hit.title}
                  onSelect={() => {
                    run(() => {
                      void navigate({ to: "/videos/$videoId", params: { videoId: hit.videoId } });
                    });
                  }}
                />
              ))}
            </CommandGroup>
          ) : null}
          {mentions.length > 0 ? (
            <CommandGroup heading="Mentioned in transcripts">
              {mentions.map((hit) => (
                <HitItem
                  key={`${hit.videoId}:${String(hit.startSeconds)}`}
                  value={`${HIT_PREFIX}said:${hit.videoId}:${String(hit.startSeconds)}`}
                  videoId={hit.videoId}
                  title={hit.title}
                  detail={`“${hit.snippet ?? ""}”`}
                  end={<Kbd className="font-mono">{formatDuration(hit.startSeconds)}</Kbd>}
                  onSelect={() => {
                    run(() => {
                      void navigate({
                        to: "/videos/$videoId",
                        params: { videoId: hit.videoId },
                        search: { t: Math.floor(hit.startSeconds) },
                      });
                    });
                  }}
                />
              ))}
            </CommandGroup>
          ) : null}
          {canEdit ? (
            <CommandGroup heading="Actions">
              {CREATE_ITEMS.map((item) => (
                <CommandItem
                  key={item.label}
                  value={item.label}
                  onSelect={() => {
                    run(() => {
                      item.run(actions);
                    });
                  }}
                >
                  <item.icon />
                  <span>{item.label}</span>
                  <Shortcut label={item.label} />
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {navGroupsFor(canManage).map((group) => (
            <CommandGroup key={group.label ?? "general"} heading={group.label ?? "Go to"}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.label}
                  value={`${group.label ?? ""} ${item.label}`}
                  onSelect={() => {
                    run(() => {
                      void navigate({ to: item.to });
                    });
                  }}
                >
                  <item.icon />
                  <span>{item.label}</span>
                  <Shortcut label={item.label} />
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {/* Last on purpose: cmdk sorts items within a group but never reorders the groups themselves. */}
          {trimmed ? (
            <CommandGroup heading="Search">
              <CommandItem
                value={SEARCH_VIDEOS}
                onSelect={() => {
                  run(() => {
                    void navigate({ to: "/search", search: { q: trimmed } });
                  });
                }}
              >
                <Search />
                <span className="truncate">Search videos for “{trimmed}”</span>
              </CommandItem>
            </CommandGroup>
          ) : null}
        </CommandList>
        <div className="text-muted-foreground bg-secondary hidden items-center gap-4 border-t px-4 py-2.5 text-xs sm:flex">
          <span className="flex items-center gap-1.5">
            <Kbd>↑↓</Kbd> Navigate
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd> Open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>⌘↵</Kbd> Open in new tab
          </span>
          {search.data?.mode === "hybrid" ? (
            <span className="ml-auto flex items-center gap-1.5 font-medium">
              <Sparkles className="text-brand size-3.5" aria-hidden />
              Semantic search
            </span>
          ) : null}
        </div>
      </Command>
    </CommandDialog>
  );
}
