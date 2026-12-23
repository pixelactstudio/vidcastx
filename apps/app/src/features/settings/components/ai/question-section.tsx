import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { AiSettings } from "#app/features/settings/utils/ai-settings";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { useSaveAiSettings } from "#app/features/settings/hooks/use-save-ai-settings";
import { extractionPatch, extractionValues } from "#app/features/settings/utils/ai-settings";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { AiExtractionSchema } from "#app/features/settings/validator/ai-settings-schema";

const EXAMPLE = `{
  "type": "object",
  "properties": {
    "speakers": { "type": "array", "items": { "type": "string" } }
  }
}`;

/** One question asked of every video, and the fields its answer has. */
export function QuestionSection({ settings }: { settings: AiSettings }) {
  const save = useSaveAiSettings();
  const form = useAppForm({
    defaultValues: extractionValues(settings),
    validators: { onSubmit: AiExtractionSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(extractionPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const available = settings.available.extraction;

  return (
    <SettingsSection
      title="Your question"
      description={`Write one question, and the AI answers it for each video in the fields you name. ${
        available
          ? "The answers are on the video page, in the API and in MCP."
          : "Needs a language model on this server."
      }`}
    >
      <SectionForm>
        <fieldset disabled={!available} className="flex flex-col gap-5">
          <form.AppField name="extractionPrompt">
            {(field) => (
              <field.TextField
                label="Question"
                multiline
                placeholder="Who speaks in the video?"
                description="Empty: nothing is asked."
              />
            )}
          </form.AppField>
          <form.Field name="extractionSchema">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="answer-schema">Fields of the answer (JSON Schema)</FieldLabel>
                  <Textarea
                    id="answer-schema"
                    className="min-h-40 font-mono text-sm"
                    spellCheck={false}
                    placeholder={EXAMPLE}
                    value={field.state.value}
                    aria-invalid={invalid}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                    }}
                  />
                  {invalid ? (
                    <FieldError errors={field.state.meta.errors} />
                  ) : (
                    <FieldDescription>
                      Name the fields you want, each as an object, array, string (enum is allowed), number, integer or
                      boolean. Every answer has all of them. Empty: one answer in free text.
                    </FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>
        </fieldset>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name="Your question" {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
