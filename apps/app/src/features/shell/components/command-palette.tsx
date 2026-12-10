import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";

import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@vidcastx/ui/components/command";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";
import { useCanManage } from "#app/features/organizations";
import { navGroupsFor } from "#app/features/shell/constants/nav-items";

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

/** An item matches when its label holds every word typed; the video search always matches. */
function filterCommands(value: string, search: string, keywords?: string[]): number {
  if (value === SEARCH_VIDEOS) return 0.01;
  const label = [value, ...(keywords ?? [])].join(" ").toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => label.includes(word)) ? 1 : 0;
}

/** ⌘K: jump to any page, start something new, or search the videos' transcripts. */
export function CommandPalette({ open, onOpenChange, actions }: CommandPaletteProps) {
  const navigate = useNavigate();
  const canManage = useCanManage();
  const [query, setQuery] = useState("");
  const trimmed = query.trim();

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function run(action: () => void) {
    onOpenChange(false);
    action();
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Go to a page, start something new or search your videos."
      className="sm:max-w-lg"
    >
      <Command filter={filterCommands}>
        <CommandInput
          placeholder="Search pages and actions, or type to search videos…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList className="max-h-96">
          <CommandGroup heading="Create">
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
                {/* As a shortcut, the description takes the item's right edge; the item's check mark stays hidden. */}
                <CommandShortcut className="truncate text-[11px] tracking-normal">{item.description}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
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
      </Command>
    </CommandDialog>
  );
}
