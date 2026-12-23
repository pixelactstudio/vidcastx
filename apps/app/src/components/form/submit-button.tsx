import type { ComponentProps } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import { useFormContext } from "#app/components/form/form-context";

interface SubmitButtonProps extends Omit<ComponentProps<typeof Button>, "type" | "className"> {
  className?: string;
  pendingLabel?: string;
}

/** Submit button that disables itself and shows a spinner while the form submits. */
export function SubmitButton({ children, pendingLabel, disabled, className, ...props }: SubmitButtonProps) {
  const form = useFormContext();
  // Before sign-in the busy button keeps its colour instead of fading.
  const busy =
    props.size === "lg" &&
    cn("disabled:opacity-100", props.variant === "outline" ? "disabled:bg-accent" : "disabled:bg-primary-hover");

  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(isSubmitting) => (
        <Button
          type="submit"
          disabled={isSubmitting || disabled}
          className={cn(isSubmitting && busy, className)}
          {...props}
        >
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? (pendingLabel ?? children) : children}
        </Button>
      )}
    </form.Subscribe>
  );
}
