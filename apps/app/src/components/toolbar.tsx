import type { ReactNode } from "react";
import { useRef } from "react";
import { ChevronDown, FilterLines, SearchLg, XClose } from "@untitledui/icons";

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
  /** Says what an applied choice is a choice of: `Status: Failed`. */
  prefix?: string;
  /** What the button says once applied, when the choice's own name does not say enough. */
  chosenText?: string;
  /** On a phone the button is the filter icon alone: the search field gets the row. */
  phoneIcon?: boolean;
}

/** A filter: a quiet button that opens its choices (a sheet on a phone). Applied, it has a ground and a clear button. */
export function FilterMenu<T extends string>({
  label,
  anyLabel,
  value,
  options,
  onValueChange,
  prefix,
  chosenText,
  phoneIcon = false,
}: FilterMenuProps<T>) {
  const chosen = options.find((option) => option.value === value);
  const chosenLabel = chosen && prefix ? `${prefix}: ${chosen.label}` : chosen?.label;
  const trigger = useRef<HTMLButtonElement>(null);
  const text = chosen ? (chosenText ?? chosenLabel) : anyLabel;
  return (
    <span className={cn("inline-flex items-center rounded-md", chosen && "bg-selected")}>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          aria-label={`${label}: ${chosen?.label ?? anyLabel}`}
          render={
            <Button
              variant="ghost"
              className={cn(
                "pr-2.5 pointer-coarse:h-11",
                phoneIcon && "max-md:border-input max-md:bg-card max-md:w-11 max-md:px-0",
                chosen && "text-foreground pr-1",
              )}
            />
          }
        >
          {phoneIcon ? <FilterLines className="md:hidden" /> : null}
          <span className={cn(phoneIcon && "max-md:hidden")}>{text}</span>
          {chosen ? null : <ChevronDown className={cn(phoneIcon && "max-md:hidden")} />}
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
          className="mr-0.5"
          aria-label={`Clear the ${label.toLowerCase()} filter`}
          onClick={() => {
            onValueChange(undefined);
            // This button goes with the filter; the keyboard goes on from the filter itself.
            trigger.current?.focus();
          }}
        >
          <XClose />
        </Button>
      ) : null}
    </span>
  );
}

/** A choice that is always made, such as the order: a quiet button showing it, opening the others. */
export function ChoiceMenu<T extends string>({
  label,
  value,
  options,
  onValueChange,
}: {
  /** Names the menu, e.g. "Sort". */
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T) => void;
}) {
  const chosen = options.find((option) => option.value === value)?.label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label}: ${chosen ?? value}`}
        render={<Button variant="ghost" className="pr-2.5 pointer-coarse:h-11" />}
      >
        {chosen}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next: unknown) => {
            const option = options.find((item) => item.value === next);
            if (option) onValueChange(option.value);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
