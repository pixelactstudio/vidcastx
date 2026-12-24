import { createFormHook } from "@tanstack/react-form";

import { CodeField } from "#app/components/form/code-field";
import { fieldContext, formContext } from "#app/components/form/form-context";
import { SubmitButton } from "#app/components/form/submit-button";
import { TextField } from "#app/components/form/text-field";

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { CodeField, TextField },
  formComponents: { SubmitButton },
});
