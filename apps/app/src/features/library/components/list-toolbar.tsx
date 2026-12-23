import type { ReactNode } from "react";
import { useId } from "react";
import { FilterLines, Grid01, List, SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LibraryView } from "#app/features/library/utils/library-view";

const VIEW_OPTIONS = [
  { value: "grid", label: <Grid01 />, ariaLabel: "Grid view" },
  { value: "list", label: <List />, ariaLabel: "List view" },
] as const;

export function ViewSwitch({ view, onViewChange }: { view: LibraryView; onViewChange: (view: LibraryView) => void }) {
  return <SegmentedControl aria-label="View" value={view} onValueChange={onViewChange} options={VIEW_OPTIONS} />;
}

interface SearchFieldProps {
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
}

export function SearchField({ label, placeholder, value, onValueChange }: SearchFieldProps) {
  return (
    <InputGroup className="w-full sm:w-72">
      <InputGroupAddon>
        <SearchLg />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
      />
    </InputGroup>
  );
}

/** The Filters button and its panel; the button says how many are on. */
export function FiltersPopover({ count, children }: { count: number; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <FilterLines />
        {count > 0 ? `Filters · ${String(count)}` : "Filters"}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-4 p-4">
        {children}
      </PopoverContent>
    </Popover>
  );
}

interface FilterSelectProps<T extends string> {
  label: string;
  /** What the first option, no filter, is called. */
  anyLabel: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T | undefined) => void;
}

export function FilterSelect<T extends string>({
  label,
  anyLabel,
  value,
  options,
  onValueChange,
}: FilterSelectProps<T>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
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
    </div>
  );
}
