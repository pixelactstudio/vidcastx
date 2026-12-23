import { useId } from "react";
import { ChevronDown } from "@untitledui/icons";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { fieldSurface } from "@vidcastx/ui/components/input";
import { cn } from "@vidcastx/ui/lib/utils";

import { InvalidMark } from "#app/components/invalid-mark";
import { MAX_TRANSLATION_LANGUAGES } from "#app/features/settings/constants/limits";
import { languageLabel, languageOptions } from "#app/features/settings/utils/language-name";

/** Several languages from a list. */
export function LanguagePicker({
  value,
  errors,
  onChange,
}: {
  value: readonly string[];
  errors: ({ message?: string } | undefined)[];
  onChange: (value: string[]) => void;
}) {
  const id = useId();
  const full = value.length >= MAX_TRANSLATION_LANGUAGES;
  return (
    <Field data-invalid={errors.length > 0}>
      <FieldLabel htmlFor={id} className="sr-only">
        Languages
      </FieldLabel>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={id}
          aria-invalid={errors.length > 0}
          className={cn(fieldSurface, "flex min-h-9 w-full items-center gap-2 px-2.75 py-1.5 text-left text-sm")}
        >
          <span className={cn("min-w-0 flex-1", value.length === 0 && "text-placeholder")}>
            {value.length === 0 ? "Choose languages" : value.map((tag) => languageLabel(tag)).join(", ")}
          </span>
          {errors.length > 0 ? <InvalidMark /> : null}
          <ChevronDown className="text-icon size-4 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 w-(--anchor-width)">
          {languageOptions(value).map(({ tag, label }) => {
            const chosen = value.includes(tag);
            return (
              <DropdownMenuCheckboxItem
                key={tag}
                checked={chosen}
                disabled={!chosen && full}
                closeOnClick={false}
                onCheckedChange={(checked) => {
                  onChange(checked ? [...value, tag] : value.filter((other) => other !== tag));
                }}
              >
                {label}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {errors.length > 0 ? (
        <FieldError errors={errors} />
      ) : (
        <FieldDescription>Up to 20 languages. With none chosen, nothing is translated.</FieldDescription>
      )}
    </Field>
  );
}
