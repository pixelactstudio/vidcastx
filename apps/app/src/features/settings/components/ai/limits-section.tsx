import type { AiSettings } from "#app/features/settings/utils/ai-settings";

import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { UnitField } from "#app/features/settings/components/shared/unit-field";
import { useSaveAiSettings } from "#app/features/settings/hooks/use-save-ai-settings";
import { formatCount, formatUsd, limitsPatch, limitsValues } from "#app/features/settings/utils/ai-settings";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { AiLimitsSchema } from "#app/features/settings/validator/ai-settings-schema";

export function LimitsSection({ settings }: { settings: AiSettings }) {
  const save = useSaveAiSettings();
  const form = useAppForm({
    defaultValues: limitsValues(settings),
    validators: { onSubmit: AiLimitsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(limitsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const { monthlyMinutes, monthlyCostUsd } = settings.serverLimits;

  return (
    <SettingsSection
      title="Monthly limits"
      description="When a month reaches a limit, new AI runs are refused until the next one. Runs already going finish."
    >
      <SectionForm>
        <form.Field name="monthlyMinutesLimit">
          {(field) => (
            <UnitField
              label="Audio per month"
              unit="minutes"
              placeholder="No limit"
              description={`Audio sent to speech-to-text. Empty: no limit of your own.${monthlyMinutes === null ? "" : ` This server allows at most ${formatCount(monthlyMinutes)}.`}`}
              value={field.state.value}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
        <form.Field name="monthlyCostLimitUsd">
          {(field) => (
            <UnitField
              label="Estimated cost per month"
              unit="US dollars"
              placeholder="No limit"
              description={`From the prices set on this server. Empty: no limit of your own.${monthlyCostUsd === null ? "" : ` This server allows at most ${formatUsd(monthlyCostUsd)}.`}`}
              value={field.state.value}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name="Monthly limits" {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
