import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@vidcastx/ui/components/command";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { CREATE_ITEMS } from "#app/features/shell/constants/create-items";
import { NAV_GROUPS } from "#app/features/shell/constants/nav-items";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: CreateActions;
}

/** ⌘K: jump to any page, start something new, or search the videos' transcripts. */
export function CommandPalette({ open, onOpenChange, actions }: CommandPaletteProps) {
  const navigate = useNavigate();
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
      <Command>
        <CommandInput
          placeholder="Search pages and actions, or type to search videos…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList className="max-h-96">
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {trimmed ? (
            <CommandGroup heading="Search">
              <CommandItem
                forceMount
                value={`search-videos ${trimmed}`}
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
                <span className="text-muted-foreground ml-auto truncate text-[11px]">{item.description}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          {NAV_GROUPS.map((group) => (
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
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
