import { ChevronDown } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { PageSection } from "#app/components/on-this-page";
import { MenuSheetTitle } from "#app/components/menu-sheet-title";
import { OnThisPage } from "#app/components/on-this-page";
import { DEFAULTS_SECTIONS } from "#app/features/settings/constants/defaults-sections";
import { useCurrentSection } from "#app/features/settings/hooks/use-current-section";
import { useSaveRegistry } from "#app/features/settings/hooks/use-save-registry";
import { useReducedMotion } from "#app/lib/use-reduced-motion";

const IDS = DEFAULTS_SECTIONS.map((section) => section.id);

function useSections(): PageSection[] {
  const { summary } = useSaveRegistry();
  return DEFAULTS_SECTIONS.map(({ id, label, part }) => ({
    id,
    label,
    mark: summary.wrong.includes(part) ? "Error" : summary.changed.includes(part) ? "Changed" : undefined,
  }));
}

/** The list of sections beside the long form, from 1280px. */
export function SectionAside() {
  const sections = useSections();
  const current = useCurrentSection(IDS);
  return (
    <div className="sticky top-22 self-start max-xl:hidden">
      <OnThisPage sections={sections} current={current} className="w-46" />
    </div>
  );
}

/** Under 1280px the same list is a menu that stays under the top bar; on a phone it stands above the title. */
export function SectionMenu() {
  const sections = useSections();
  const current = useCurrentSection(IDS);
  const reducedMotion = useReducedMotion();
  const label = sections.find((section) => section.id === current)?.label;
  return (
    <div className="bg-background border-border sticky top-14 z-10 -mx-4 border-b px-4 py-2 max-md:order-first max-md:-mt-5 md:top-16 md:-mx-6 md:px-6 lg:-mx-8 lg:px-8 xl:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Go to section"
          render={<Button variant="outline" className="w-full justify-between md:w-70" />}
        >
          <span className="truncate">{label}</span>
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-70">
          <MenuSheetTitle title="Go to section" />
          <DropdownMenuRadioGroup
            value={current}
            onValueChange={(next: unknown) => {
              const section = sections.find((entry) => entry.id === next);
              if (section) {
                document
                  .querySelector(`#${section.id}`)
                  ?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
              }
            }}
          >
            {sections.map((section) => (
              <DropdownMenuRadioItem key={section.id} value={section.id}>
                {section.label}
                {section.mark ? <span className="text-muted-foreground ml-auto text-xs">{section.mark}</span> : null}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
