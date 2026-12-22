import type { ComponentProps } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { useFormContext } from "#app/components/form/form-context";

interface SubmitButtonProps extends Omit<ComponentProps<typeof Button>, "type"> {
  pendingLabel?: string;
}

/** Submit button that disables itself and shows a spinner while the form submits. */
export function SubmitButton({ children, pendingLabel, disabled, ...props }: SubmitButtonProps) {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(isSubmitting) => (
        <Button type="submit" disabled={isSubmitting || disabled} {...props}>
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? (pendingLabel ?? children) : children}
        </Button>
      )}
    </form.Subscribe>
  );
}
