import type { ReactNode } from "react";
import { useBlocker } from "@tanstack/react-router";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useCssHeight } from "#app/lib/use-css-height";

interface SaveBarProps {
  /** Whether there are changes to keep or drop; the bar shows only then. */
  dirty: boolean;
  saving?: boolean;
  onDiscard: () => void;
  /** Saves, when there is no `form` to submit. */
  onSave?: () => void;
  /** The id of the form the button submits. */
  form?: string;
  message?: ReactNode;
  /** How many fields a refused save found fault with; said in place of the message. */
  invalid?: number;
  /** What leaving the page would lose. */
  lost?: string;
  /** Shows the bar although nothing changed yet: a form that is a page of its own. */
  open?: boolean;
  discardLabel?: string;
  saveLabel?: string;
}

/**
 * One bar for a page's unsaved changes, at the foot of the window. While it shows, leaving the page asks first.
 */
export function SaveBar({
  dirty,
  saving = false,
  onDiscard,
  onSave,
  form,
  message = "You have changes that are not saved.",
  invalid = 0,
  lost = "Your changes are lost.",
  open = dirty,
  discardLabel = "Discard",
  saveLabel = "Save changes",
}: SaveBarProps) {
  const blocker = useBlocker({
    // A jump to a section of the same page loses nothing.
    shouldBlockFn: ({ current, next }) =>
      dirty && (current.pathname !== next.pathname || JSON.stringify(current.search) !== JSON.stringify(next.search)),
    enableBeforeUnload: () => dirty,
    disabled: !dirty,
    withResolver: true,
  });
  const heightRef = useCssHeight("--save-bar-height");

  return (
    <>
      {open ? (
        <>
          {/* Room under the last field, so the bar covers nothing. */}
          <div aria-hidden className="h-20 shrink-0 max-md:h-24" />
          <div
            ref={heightRef}
            role="region"
            aria-label="Unsaved changes"
            className="bg-background border-border fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t px-4 pt-3 pb-4 md:left-16 md:flex-row md:items-center md:justify-between md:gap-4 md:px-8 md:py-3 lg:left-64"
          >
            <p className="text-secondary-foreground text-sm">
              {invalid === 0
                ? message
                : `${String(invalid)} ${invalid === 1 ? "field needs" : "fields need"} a change before this can be saved.`}
            </p>
            <div className="flex gap-2 max-md:*:h-11 max-md:*:flex-1 max-md:*:text-base">
              <Button variant="outline" disabled={saving} onClick={onDiscard}>
                {discardLabel}
              </Button>
              <Button
                type={form ? "submit" : "button"}
                form={form}
                disabled={saving}
                // A busy button keeps its colour instead of fading.
                className="disabled:bg-primary-hover disabled:opacity-100"
                onClick={onSave}
              >
                {saving ? <Spinner /> : null}
                {saving ? "Saving" : saveLabel}
              </Button>
            </div>
          </div>
        </>
      ) : null}
      <ConfirmDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
        title="Leave without saving?"
        description={lost}
        cancelLabel="Keep editing"
        confirmLabel="Leave"
        onConfirm={() => {
          blocker.proceed?.();
        }}
      />
    </>
  );
}
