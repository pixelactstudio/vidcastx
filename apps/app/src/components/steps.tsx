import { Check, XClose } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

export interface Step {
  title: string;
  /** Other words where the screen is a phone's. */
  phoneTitle?: string;
  text?: string;
  state: "done" | "current" | "waiting" | "failed";
}

const STATE_NAMES = { done: "Done", current: "Now", waiting: "Not yet", failed: "Failed" } as const;

function Dot({ state }: { state: Step["state"] }) {
  return (
    <span
      aria-hidden
      className={cn(
        "text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full",
        state === "done" && "bg-success-solid",
        state === "failed" && "bg-destructive-solid",
        state === "current" && "border-primary border-2",
        state === "waiting" && "border-input border-2",
      )}
    >
      {state === "done" ? <Check className="size-3" strokeWidth={3} /> : null}
      {state === "failed" ? <XClose className="size-3" strokeWidth={3} /> : null}
      {state === "current" ? <span className="bg-primary size-2 rounded-full" /> : null}
    </span>
  );
}

/** What happens one after another, down the page: done, now, not yet or failed. */
export function Steps({ label, steps }: { label: string; steps: readonly Step[] }) {
  return (
    <ol aria-label={label} className="flex flex-col gap-1">
      {steps.map((step, index) => (
        <li key={step.title} aria-current={step.state === "current" ? "step" : undefined} className="flex gap-3">
          <div className="flex w-5 shrink-0 flex-col items-center gap-1">
            <Dot state={step.state} />
            {index < steps.length - 1 ? (
              <span
                aria-hidden
                className={cn("w-0.5 flex-1", step.state === "done" ? "bg-success-solid" : "bg-border")}
              />
            ) : null}
          </div>
          <div className={cn("flex min-w-0 flex-col gap-0.5", index < steps.length - 1 && "pb-5")}>
            <p
              className={cn(
                "text-sm font-medium",
                step.state === "waiting" ? "text-muted-foreground" : "text-foreground",
              )}
            >
              <span className="sr-only">{STATE_NAMES[step.state]}: </span>
              <span className={cn(step.phoneTitle && "max-md:hidden")}>{step.title}</span>
              {step.phoneTitle ? <span className="md:hidden">{step.phoneTitle}</span> : null}
            </p>
            {step.text ? <p className="text-muted-foreground text-sm">{step.text}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
