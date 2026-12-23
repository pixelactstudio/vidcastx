import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, FilterLines, XClose } from "@untitledui/icons";
import { z } from "zod";

import { Button } from "@vidcastx/ui/components/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@vidcastx/ui/components/command";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { cn } from "@vidcastx/ui/lib/utils";

import type { AllVideosFilters } from "#app/features/library/utils/library-view";
import { useAppForm } from "#app/components/form/use-app-form";
import { FilterMenu, ToolbarFilters } from "#app/components/toolbar";
import { isNarrowed, NO_FILTERS } from "#app/features/library/utils/active-filters";
import { countLabel } from "#app/features/library/utils/browse";
import {
  ACCESS_FILTER_LABELS,
  ACCESS_FILTERS,
  CREATED_RANGE_LABELS,
  CREATED_RANGES,
  REVIEW_LABELS,
  REVIEW_STATES,
  VIDEO_TYPE_LABELS,
  VIDEO_TYPES,
} from "#app/features/library/utils/library-view";
import { useActiveOrg } from "#app/features/organizations";
import { STATUS_LABELS, VIDEO_STATUSES, videoTagsQueryOptions } from "#app/features/videos";

/** From this many tags on, the tag filter has a search field. */
const SEARCHABLE_TAGS = 40;

const STATUS_OPTIONS = VIDEO_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }));
const CREATED_OPTIONS = CREATED_RANGES.filter((value) => value !== "any").map((value) => ({
  value,
  label: CREATED_RANGE_LABELS[value],
}));
const TYPE_OPTIONS = VIDEO_TYPES.map((value) => ({ value, label: VIDEO_TYPE_LABELS[value] }));
const ACCESS_OPTIONS = ACCESS_FILTERS.map((value) => ({ value, label: ACCESS_FILTER_LABELS[value] }));
const REVIEW_OPTIONS = REVIEW_STATES.map((value) => ({ value, label: REVIEW_LABELS[value] }));

const ExternalIdSchema = z.object({ externalId: z.string().trim().max(128, "Use at most 128 characters") });

interface VideoFiltersProps {
  filters: AllVideosFilters;
  onFiltersChange: (change: Partial<AllVideosFilters>) => void;
}

interface TagOption {
  value: string;
  label: string;
  /** How many videos have it; not known for a tag that only a shared link still names. */
  count?: number;
}

function useTagOptions(current: string | undefined): TagOption[] {
  const { id: orgId } = useActiveOrg();
  const tags = useQuery(videoTagsQueryOptions(orgId));
  const options: TagOption[] = (tags.data ?? []).map((entry) => ({
    value: entry.tag,
    label: `${entry.tag} (${String(entry.count)})`,
    count: entry.count,
  }));
  // A tag nobody uses any more can still be in a shared link.
  if (current && !options.some((option) => option.value === current))
    options.unshift({ value: current, label: current });
  return options;
}

/** An applied filter that has no menu of its own to return to: what it is, and a button that takes it off. */
function Applied({ label, onClear, focus }: { label: string; onClear: () => void; focus?: boolean }) {
  return (
    <span className="bg-selected inline-flex h-9 items-center gap-1 rounded-md pl-3 text-sm font-semibold">
      {label}
      <Button
        variant="ghost"
        size="icon-xs"
        className="mr-1"
        aria-label={`Clear ${label}`}
        // Just chosen here: the button that opened the choices is gone.
        autoFocus={focus}
        onClick={onClear}
      >
        <XClose />
      </Button>
    </span>
  );
}

/** Below 1360 the row has no room for six filters; the others are in "Filters" and show here only while applied. */
function WideOnly({ applied, children }: { applied: boolean; children: ReactNode }) {
  return <span className={cn("contents", !applied && "max-[1360px]:hidden")}>{children}</span>;
}

/** A long list of tags, with a field to find one. */
function TagSearch({
  value,
  options,
  onValueChange,
}: {
  value: string | undefined;
  options: TagOption[];
  onValueChange: (value: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(false);
  // Clearing takes its own button away: the filter's button that comes back in its place gets the focus.
  const [cleared, setCleared] = useState(false);
  if (value) {
    return (
      <Applied
        focus={picked}
        label={`Tag: ${value}`}
        onClear={() => {
          setCleared(true);
          onValueChange(undefined);
        }}
      />
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger autoFocus={cleared} render={<Button variant="ghost" className="pr-2.5 pointer-coarse:h-11" />}>
        Any tag
        <ChevronDown />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder="Find a tag" aria-label="Find a tag" />
          <CommandList className="max-h-96">
            <CommandEmpty>No such tag</CommandEmpty>
            {/* This branch has no tag chosen, so "Any tag" is the current choice. */}
            <CommandItem
              value="Any tag"
              onSelect={() => {
                setOpen(false);
              }}
            >
              Any tag
              <Check className="text-brand ml-auto" />
            </CommandItem>
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                onSelect={() => {
                  setOpen(false);
                  setPicked(true);
                  onValueChange(option.value);
                }}
              >
                <span className="min-w-0 truncate">{option.value}</span>
                <CommandShortcut className="tabular-nums">{option.count}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** `inSheet`: no button of its own; the value applies when the field is left, as the other choices apply at once. */
function ExternalIdForm({
  value,
  onApply,
  inSheet = false,
}: {
  value: string;
  onApply: (value: string | undefined) => void;
  inSheet?: boolean;
}) {
  const form = useAppForm({
    defaultValues: { externalId: value },
    validators: { onSubmit: ExternalIdSchema },
    onSubmit: ({ value: submitted }) => {
      onApply(submitted.externalId.trim() || undefined);
    },
  });
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      onBlur={
        inSheet
          ? () => {
              if (form.state.values.externalId.trim() !== value) void form.handleSubmit();
            }
          : undefined
      }
    >
      <form.AppField name="externalId">
        {(field) => (
          <field.TextField
            label="External ID"
            placeholder="main-hall-31"
            description="The whole ID, as your app sent it."
            autoFocus={!inSheet}
          />
        )}
      </form.AppField>
      {inSheet ? null : (
        <form.AppForm>
          <form.SubmitButton pendingLabel="Applying...">Apply</form.SubmitButton>
        </form.AppForm>
      )}
    </form>
  );
}

function ExternalIdFilter({
  value,
  onValueChange,
}: {
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(false);
  // Clearing takes its own button away: the filter's button that comes back in its place gets the focus.
  const [cleared, setCleared] = useState(false);
  if (value) {
    return (
      <Applied
        focus={picked}
        label={`External ID: ${value}`}
        onClear={() => {
          setCleared(true);
          onValueChange(undefined);
        }}
      />
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger autoFocus={cleared} render={<Button variant="ghost" className="pr-2.5 pointer-coarse:h-11" />}>
        External ID
        <ChevronDown />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-4">
        <ExternalIdForm
          value=""
          onApply={(next) => {
            setOpen(false);
            setPicked(true);
            onValueChange(next);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** The filters in a row, from a tablet up. */
export function FilterRow({ filters, onFiltersChange }: VideoFiltersProps) {
  const tagOptions = useTagOptions(filters.tag);
  const row = useRef<HTMLDivElement>(null);
  const apply = (change: Partial<AllVideosFilters>) => {
    onFiltersChange({ ...change, page: 1 });
  };
  /** For a button that goes away with what it clears: the focus moves to the first filter. */
  const clear = (change: Partial<AllVideosFilters>) => {
    apply(change);
    row.current?.querySelector("button")?.focus();
  };
  return (
    // With room for every filter, the row takes what the search field leaves and wraps one filter at a time.
    <div ref={row} className="min-w-0 max-md:hidden min-[1360px]:flex-1">
      <ToolbarFilters>
        <FilterMenu
          label="Status"
          prefix="Status"
          anyLabel="Any status"
          value={filters.status}
          options={STATUS_OPTIONS}
          onValueChange={(status) => {
            apply({ status });
          }}
        />
        <FilterMenu
          label="Created"
          anyLabel="Any time"
          value={filters.created === "any" ? undefined : filters.created}
          options={CREATED_OPTIONS}
          onValueChange={(created) => {
            apply({ created: created ?? "any" });
          }}
        />
        <WideOnly applied={filters.tag !== undefined}>
          {tagOptions.length >= SEARCHABLE_TAGS ? (
            <TagSearch
              value={filters.tag}
              options={tagOptions}
              onValueChange={(tag) => {
                apply({ tag });
              }}
            />
          ) : (
            <FilterMenu
              label="Tag"
              prefix="Tag"
              anyLabel="Any tag"
              value={filters.tag}
              options={tagOptions}
              onValueChange={(tag) => {
                apply({ tag });
              }}
            />
          )}
        </WideOnly>
        <WideOnly applied={filters.access !== undefined}>
          <FilterMenu
            label="Accessibility"
            anyLabel="Any accessibility"
            value={filters.access}
            options={ACCESS_OPTIONS}
            onValueChange={(access) => {
              apply({ access });
            }}
          />
        </WideOnly>
        <WideOnly applied={filters.externalId !== undefined}>
          <ExternalIdFilter
            value={filters.externalId}
            onValueChange={(externalId) => {
              apply({ externalId });
            }}
          />
        </WideOnly>
        <WideOnly applied={filters.type !== undefined}>
          <FilterMenu
            label="Type"
            anyLabel="Any type"
            value={filters.type}
            options={TYPE_OPTIONS}
            onValueChange={(type) => {
              apply({ type });
            }}
          />
        </WideOnly>
        {filters.review ? (
          <Applied
            label={REVIEW_LABELS[filters.review]}
            onClear={() => {
              clear({ review: undefined });
            }}
          />
        ) : null}
        {/* A title typed in the search field narrows the list too. */}
        {filters.q !== undefined || isNarrowed(filters) ? (
          <Button
            variant="link"
            onClick={() => {
              clear({ ...NO_FILTERS, q: undefined });
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </ToolbarFilters>
    </div>
  );
}

function SheetSelect<T extends string>({
  label,
  anyLabel,
  value,
  options,
  onValueChange,
}: {
  label: string;
  anyLabel: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T | undefined) => void;
}) {
  const id = `filter-${label.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value ?? ""}
        onChange={(event) => {
          onValueChange(options.find((option) => option.value === event.target.value)?.value);
        }}
      >
        <NativeSelectOption value="">{anyLabel}</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** Below 1360 (on a phone, the only way) every filter is in one sheet; a choice applies at once and the button says how many videos it leaves. */
export function FilterSheet({ filters, onFiltersChange, total }: VideoFiltersProps & { total: number | undefined }) {
  const [open, setOpen] = useState(false);
  const tagOptions = useTagOptions(filters.tag);
  const apply = (change: Partial<AllVideosFilters>) => {
    onFiltersChange({ ...change, page: 1 });
  };
  return (
    <>
      <Button
        variant="outline"
        className={cn("max-md:h-11 min-[1360px]:hidden", isNarrowed(filters) && "bg-selected")}
        onClick={() => {
          setOpen(true);
        }}
      >
        <FilterLines />
        Filters
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
          </DialogHeader>
          <DialogBody className="gap-4">
            <SheetSelect
              label="Status"
              anyLabel="Any status"
              value={filters.status}
              options={STATUS_OPTIONS}
              onValueChange={(status) => {
                apply({ status });
              }}
            />
            <SheetSelect
              label="Created"
              anyLabel="Any time"
              value={filters.created === "any" ? undefined : filters.created}
              options={CREATED_OPTIONS}
              onValueChange={(created) => {
                apply({ created: created ?? "any" });
              }}
            />
            <SheetSelect
              label="Tag"
              anyLabel="Any tag"
              value={filters.tag}
              options={tagOptions}
              onValueChange={(tag) => {
                apply({ tag });
              }}
            />
            <SheetSelect
              label="Accessibility"
              anyLabel="Any accessibility"
              value={filters.access}
              options={ACCESS_OPTIONS}
              onValueChange={(access) => {
                apply({ access });
              }}
            />
            {/* The home page's links set it, so it is offered only while it is on. */}
            {filters.review ? (
              <SheetSelect
                label="Review"
                anyLabel="Any review state"
                value={filters.review}
                options={REVIEW_OPTIONS}
                onValueChange={(review) => {
                  apply({ review });
                }}
              />
            ) : null}
            <SheetSelect
              label="Type"
              anyLabel="Any type"
              value={filters.type}
              options={TYPE_OPTIONS}
              onValueChange={(type) => {
                apply({ type });
              }}
            />
            <ExternalIdForm
              inSheet
              key={filters.externalId ?? ""}
              value={filters.externalId ?? ""}
              onApply={(externalId) => {
                apply({ externalId });
              }}
            />
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!isNarrowed(filters)}
              onClick={() => {
                apply(NO_FILTERS);
              }}
            >
              Clear filters
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
              }}
            >
              {total === undefined ? "Show videos" : `Show ${countLabel(total, "video")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
