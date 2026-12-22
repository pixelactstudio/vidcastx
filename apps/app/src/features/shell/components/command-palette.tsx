import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Film01, SearchLg, Stars01 } from "@untitledui/icons";

import {
  Command,
  CommandDialog,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@vidcastx/ui/components/command";
import { Kbd } from "@vidcastx/ui/components/kbd";

import { Thumbnail } from "#app/components/thumbnail";
import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { searchQueryOptions } from "#app/features/search";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";
import { navGroupsFor } from "#app/features/shell/constants/nav-items";
import { usePaletteShortcutLabel } from "#app/features/shell/hooks/use-palette-shortcut-label";
import { shortcutHint } from "#app/features/shell/utils/shortcuts";
import { videoQueryOptions } from "#app/features/videos";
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

/** The end of a row: its shortcut, and on the highlighted row "Enter" (drawn by CSS, so it is not part of the name). */
function ItemEnd({ label }: { label: string }) {
  const hint = shortcutHint(label);
  return (
    <CommandShortcut className="group-data-selected/command-item:after:content-['Enter'] max-md:hidden">
      {hint ? <Kbd className="group-data-selected/command-item:hidden">{hint}</Kbd> : null}
    </CommandShortcut>
  );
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
        <Thumbnail url={video.thumbnailUrl} className="w-12 rounded-sm" />
      ) : (
        <span className="bg-media-placeholder flex aspect-video w-12 shrink-0 items-center justify-center rounded-sm">
          <Film01 />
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

  const videoFound = titled.length > 0 || mentions.length > 0;
  const usesMeta = usePaletteShortcutLabel().startsWith("⌘");

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Go to a page, start something new or search your videos."
    >
      <Command filter={filterCommands} onKeyDown={onKeyDown} loop>
        <CommandInput placeholder="Search or jump to…" value={query} onValueChange={setQuery} />
        <CommandList>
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
                  end={<CommandShortcut className="tabular-nums">{formatDuration(hit.startSeconds)}</CommandShortcut>}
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
            <CommandGroup heading="Create">
              {CREATE_ITEMS.map((item) => (
                <CommandItem
                  key={item.label}
                  value={item.label}
                  className="items-start [&>svg]:mt-0.5"
                  onSelect={() => {
                    run(() => {
                      item.run(actions);
                    });
                  }}
                >
                  <item.icon />
                  <span className="flex min-w-0 flex-col">
                    <span>{item.label}</span>
                    <span className="text-muted-foreground text-xs font-normal">
                      {item.paletteDescription ?? item.description}
                    </span>
                  </span>
                  <ItemEnd label={item.label} />
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {navGroupsFor({ canManage, canEdit }, trimmed !== "").map((group) => (
            <CommandGroup key={group.label} heading={group.label}>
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
                  <span className="truncate">{item.label}</span>
                  <ItemEnd label={item.label} />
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
                <SearchLg />
                <span className="truncate">Search videos for “{trimmed}”</span>
              </CommandItem>
            </CommandGroup>
          ) : null}
        </CommandList>
        <CommandFooter>
          <span>↑ ↓ to move</span>
          <span>Enter to open</span>
          <span>Esc to close</span>
          {videoFound ? <span>{usesMeta ? "⌘" : "Ctrl"} Enter for a new tab</span> : null}
          {search.data?.mode === "hybrid" ? (
            <span className="ml-auto flex items-center gap-1.5 font-medium">
              <Stars01 className="text-brand size-3.5" />
              Semantic search
            </span>
          ) : null}
        </CommandFooter>
      </Command>
    </CommandDialog>
  );
}
