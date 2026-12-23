import type { ReactNode } from "react";
import { ChevronDown, SearchLg, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItemText,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { cn } from "@vidcastx/ui/lib/utils";

/** The row above a list: the search field, then the filters, then whatever belongs at the end. */
export function Toolbar({ children, end, className }: { children: ReactNode; end?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      {children}
      {end ? <div className="ml-auto flex items-center gap-3">{end}</div> : null}
    </div>
  );
}

/** The filters of a `Toolbar`, 4px apart. */
export function ToolbarFilters({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-1">{children}</div>;
}

/** The toolbar's search field: 280px, the full width on a phone, and the first to give way. */
export function SearchInput({
  label,
  placeholder,
  value,
  onValueChange,
  className,
}: {
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}) {
  return (
    <InputGroup className={cn("w-70 min-w-40 max-md:w-full", className)}>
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

interface FilterMenuProps<T extends string> {
  /** Names the menu, e.g. "Status". */
  label: string;
  /** What no filter is called, e.g. "All statuses". */
  anyLabel: string;
  value: T | undefined;
  /** `description` is a grey line that says what the choice means. */
  options: readonly { value: T; label: string; description?: string }[];
  onValueChange: (value: T | undefined) => void;
  /** What the button says once applied, when the choice's own name does not say enough. */
  chosenText?: string;
}

/** A filter: a quiet button that opens its choices (a sheet on a phone). Applied, it has a ground and a clear button. */
export function FilterMenu<T extends string>({
  label,
  anyLabel,
  value,
  options,
  onValueChange,
  chosenText,
}: FilterMenuProps<T>) {
  const chosen = options.find((option) => option.value === value);
  const text = chosen ? (chosenText ?? chosen.label) : anyLabel;
  return (
    <span className={cn("inline-flex items-center rounded-md", chosen && "bg-selected")}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${label}: ${chosen?.label ?? anyLabel}`}
          render={<Button variant="ghost" className={cn("pr-2.5 pointer-coarse:h-11", chosen && "text-foreground")} />}
        >
          {text}
          {chosen ? null : <ChevronDown />}
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup
            value={value ?? ""}
            onValueChange={(next: unknown) => {
              onValueChange(options.find((option) => option.value === next)?.value);
            }}
          >
            <DropdownMenuRadioItem value="">{anyLabel}</DropdownMenuRadioItem>
            {options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.description ? (
                  <DropdownMenuItemText title={option.label} description={option.description} />
                ) : (
                  option.label
                )}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {chosen ? (
        <Button
          variant="ghost"
          size="icon-xs"
          className="mr-1"
          aria-label={`Clear the ${label.toLowerCase()} filter`}
          onClick={() => {
            onValueChange(undefined);
          }}
        >
          <XClose />
        </Button>
      ) : null}
    </span>
  );
}
