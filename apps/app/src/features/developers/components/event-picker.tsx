import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { FieldError } from "@vidcastx/ui/components/field";
import { cn } from "@vidcastx/ui/lib/utils";

import type { WebhookEventType } from "#app/features/developers/constants/webhook-events";
import { SearchInput } from "#app/components/toolbar";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { matchingGroups } from "#app/features/developers/utils/event-search";
import { toggleEvent } from "#app/features/developers/utils/webhook-form";

type Group = ReturnType<typeof matchingGroups>[number];

interface EventGroupProps {
  group: Group;
  value: readonly WebhookEventType[];
  onChange: (value: WebhookEventType[]) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searching: boolean;
}

/** "2 of 11 selected" (the last word is dropped on a phone), "4 events", or "2 matches" while searching. */
function GroupCount({ chosen, total, searching }: { chosen: number; total: number; searching: boolean }) {
  if (searching) return `${String(total)} ${total === 1 ? "match" : "matches"}`;
  if (chosen === 0) return `${String(total)} ${total === 1 ? "event" : "events"}`;
  return (
    <>
      {chosen} of {total}
      <span className="max-md:hidden"> selected</span>
    </>
  );
}

function EventGroup({ group, value, onChange, open, onOpenChange, searching }: EventGroupProps) {
  const listId = useId();
  const chosen = group.events.filter((event) => value.includes(event.type)).length;
  const all = chosen === group.events.length;
  const Chevron = open ? ChevronUp : ChevronDown;

  function setAll(checked: boolean) {
    const next = group.events.reduce<WebhookEventType[]>(
      (events, event) => toggleEvent(events, event.type, checked),
      [...value],
    );
    onChange(next);
  }

  return (
    <div className="border-border border-b last:border-b-0">
      <div className="bg-secondary flex min-h-11 items-center gap-3 px-4">
        <Checkbox
          aria-label={`All ${group.label} events`}
          checked={all}
          indeterminate={chosen > 0 && !all}
          onCheckedChange={(checked) => {
            setAll(checked);
          }}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-xs text-left text-sm outline-none focus-visible:ring-2"
          onClick={() => {
            onOpenChange(!open);
          }}
        >
          <span className="text-foreground truncate font-medium">{group.label}</span>
          <span className="text-muted-foreground shrink-0">
            <GroupCount chosen={chosen} total={group.events.length} searching={searching} />
          </span>
          <Chevron aria-hidden className="text-icon ml-auto size-4 shrink-0" />
        </button>
      </div>
      {open ? (
        <ul id={listId} className="border-border flex flex-col border-t py-1.5">
          {group.events.map((event) => (
            <li key={event.type}>
              <label className="flex cursor-pointer items-start gap-3 py-2 pr-4 pl-10 md:items-center md:py-1.5 md:pl-10">
                <Checkbox
                  className="max-md:mt-0.5"
                  checked={value.includes(event.type)}
                  onCheckedChange={(checked) => {
                    onChange(toggleEvent(value, event.type, checked));
                  }}
                />
                <span className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-center md:gap-3">
                  <code className="text-foreground shrink-0 font-mono text-xs break-all md:w-56">{event.type}</code>
                  <span className="text-muted-foreground text-sm">{event.description}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The events to send, in groups with a box for all of each, and a search through all of them. */
export function EventPicker({
  value,
  onChange,
  error,
}: {
  value: readonly WebhookEventType[];
  onChange: (value: WebhookEventType[]) => void;
  error?: string;
}) {
  const [query, setQuery] = useState("");
  // An endpoint being edited opens the groups it has events in.
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        matchingGroups("")
          .filter((group) => group.events.some((event) => value.includes(event.type)))
          .map((group) => group.label),
      ),
  );
  const searching = query.trim() !== "";
  const groups = matchingGroups(query);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SearchInput label="Search events" placeholder="Search events" value={query} onValueChange={setQuery} />
        <p
          aria-live="polite"
          className={cn("text-sm tabular-nums", error ? "text-destructive" : "text-secondary-foreground")}
        >
          {value.length} of {WEBHOOK_EVENT_TYPES.length} selected
        </p>
        {value.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            className="md:ml-auto"
            onClick={() => {
              onChange([]);
            }}
          >
            Clear selection
          </Button>
        ) : null}
      </div>
      <fieldset className={cn("min-w-0 overflow-hidden rounded-lg border", error ? "border-invalid" : "border-border")}>
        <legend className="sr-only">Selected events</legend>
        {groups.length === 0 ? (
          <p className="text-muted-foreground px-4 py-3 text-sm">No event matches “{query.trim()}”.</p>
        ) : null}
        {groups.map((group) => (
          <EventGroup
            key={group.label}
            group={group}
            value={value}
            onChange={onChange}
            searching={searching}
            // A search shows what it found.
            open={searching || opened.has(group.label)}
            onOpenChange={(open) => {
              const next = new Set(opened);
              if (open) next.add(group.label);
              else next.delete(group.label);
              setOpened(next);
            }}
          />
        ))}
      </fieldset>
      {error ? <FieldError>{error}</FieldError> : null}
    </div>
  );
}
