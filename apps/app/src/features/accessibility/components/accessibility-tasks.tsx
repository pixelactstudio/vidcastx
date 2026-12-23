import type { Icon } from "@vidcastx/ui/lib/icon";
import { Link } from "@tanstack/react-router";
import { FileCheck02, MessageXSquare, VolumeMax } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { AccessibilityReport } from "#app/features/accessibility/api/accessibility-queries";
import type { AccessFilter } from "#app/features/library";
import { Section } from "#app/components/section";
import { useCanEdit } from "#app/features/organizations";

interface Task {
  access: AccessFilter;
  icon: Icon;
  count: number;
  /** What follows "1 video" and "2 videos". */
  one: string;
  many: string;
  help: string;
  action: string;
}

function tasks(report: AccessibilityReport): Task[] {
  return [
    {
      access: "unreviewed-captions",
      icon: FileCheck02,
      count: report.captions.auto,
      one: "has captions nobody has reviewed",
      many: "have captions nobody has reviewed",
      help: "Read them once against the sound, correct them, and mark them as reviewed.",
      action: "Review captions",
    },
    {
      access: "no-captions",
      icon: MessageXSquare,
      count: report.captions.none,
      one: "has no captions",
      many: "have no captions",
      help: "Generate them, or upload a WebVTT or SRT file.",
      action: "Add captions",
    },
    {
      access: "no-audio-description",
      icon: VolumeMax,
      count: report.total - report.audioDescriptionStated,
      one: "does not say if an audio description is there",
      many: "do not say if an audio description is there",
      help: "State it once in the details of a video: included, or not needed.",
      action: "See videos",
    },
  ];
}

/** The three things that can be missing, each with the videos it is missing from. */
export function AccessibilityTasks({ report }: { report: AccessibilityReport }) {
  const canEdit = useCanEdit();
  const open = tasks(report).filter((task) => task.count > 0);
  if (open.length === 0) return null;
  return (
    <Section title="What is missing" description="A video can be in more than one group.">
      <ul className="border-border flex flex-col border-t">
        {open.map(({ access, icon: TaskIcon, count, one, many, help, action }) => (
          <li key={access} className="border-border flex gap-3 border-b py-4 md:items-center">
            <TaskIcon aria-hidden className="text-icon size-5 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-foreground text-sm font-medium tabular-nums">
                  {count.toLocaleString("en-US")} {count === 1 ? "video" : "videos"} {count === 1 ? one : many}
                </p>
                <p className="text-muted-foreground text-sm">{help}</p>
              </div>
              <Link
                to="/videos"
                search={{ access, status: "ready" }}
                className={cn(buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" }))}
              >
                {canEdit ? action : "See videos"}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
