import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";

import type { AiSettings } from "#app/features/settings/utils/ai-settings";
import { ChipsInput } from "#app/components/chips-input";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { useSaveAiSettings } from "#app/features/settings/hooks/use-save-ai-settings";
import { outputsPatch, outputsValues } from "#app/features/settings/utils/ai-settings";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { AiOutputsSchema } from "#app/features/settings/validator/ai-settings-schema";

export function TagsSection({ settings }: { settings: AiSettings }) {
  const save = useSaveAiSettings();
  const form = useAppForm({
    defaultValues: outputsValues(settings),
    validators: { onSubmit: AiOutputsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(outputsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Tags and instructions"
      description="Keywords for every video, and how chapters, summaries and tags are written. Applies to each next AI run."
    >
      <SectionForm>
        <form.Field name="tagsEnabled">
          {(field) => (
            <SwitchRow
              title="AI tags"
              description={
                settings.available.tags
                  ? "Up to 10 keywords for each video, taken from its transcript. One more call to the language model per run."
                  : "Needs a language model on this server."
              }
              checked={field.state.value}
              disabled={!settings.available.tags}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.AppField name="instructions">
          {(field) => (
            <field.TextField
              label="Instructions"
              multiline
              placeholder="Write for engineers. Call the product Acme Cloud."
              description="Added to the prompts for chapters, summaries and tags. Built-in rules win. Up to 2,000 characters."
            />
          )}
        </form.AppField>
        <form.Field name="keywords">
          {(field) => {
            const invalid = !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="ai-keywords">Keywords</FieldLabel>
                <ChipsInput
                  id="ai-keywords"
                  value={field.state.value}
                  aria-invalid={invalid}
                  onChange={field.handleChange}
                />
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : (
                  <FieldDescription>
                    Names and terms to spell right, in transcripts, chapters, summaries, tags and translations.
                  </FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name="Tags and instructions" {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
