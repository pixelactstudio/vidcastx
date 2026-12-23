import { cn } from "@vidcastx/ui/lib/utils";

export interface PageSection {
  /** The id of the section's element. */
  id: string;
  label: string;
  mark?: "Changed" | "Error";
}

/** The way down a long page: its sections, with a mark on the changed and the wrong ones. */
export function OnThisPage({ sections, className }: { sections: readonly PageSection[]; className?: string }) {
  return (
    <nav aria-label="On this page" className={cn("flex w-50 shrink-0 flex-col gap-2", className)}>
      <p className="text-foreground text-sm font-medium">On this page</p>
      <ul className="flex flex-col">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-8 items-center justify-between gap-2 rounded-xs text-sm outline-none focus-visible:ring-2"
            >
              {section.label}
              {section.mark ? (
                <span className={cn("text-xs", section.mark === "Error" ? "text-destructive" : "text-quaternary")}>
                  {section.mark}
                </span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
