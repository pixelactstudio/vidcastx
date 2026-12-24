import { AlertCircle } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

export interface PageSection {
  /** The id of the section's element. */
  id: string;
  label: string;
  mark?: "Changed" | "Error";
}

/** The way down a long page: its sections, with a mark on the changed and the wrong ones. */
export function OnThisPage({
  sections,
  current,
  className,
}: {
  sections: readonly PageSection[];
  /** The id of the section on screen. */
  current?: string | undefined;
  className?: string;
}) {
  return (
    <nav aria-label="On this page" className={cn("flex w-50 shrink-0 flex-col gap-2", className)}>
      <p className="text-muted-foreground text-xs">On this page</p>
      <ul className="border-border flex flex-col border-l-2">
        {sections.map((section) => {
          const active = section.id === current;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={active ? "location" : undefined}
                className={cn(
                  "focus-visible:ring-ring -ml-0.5 flex min-h-8 items-center justify-between gap-2 border-l-2 border-transparent pl-3 text-sm outline-none focus-visible:ring-2 pointer-coarse:min-h-11",
                  active ? "border-primary text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {section.label}
                {section.mark === "Error" ? (
                  <AlertCircle aria-label="Has an error" className="text-destructive size-4 shrink-0" />
                ) : section.mark === "Changed" ? (
                  <span role="img" aria-label="Changed" className="bg-icon size-1.5 shrink-0 rounded-full" />
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
