import { useId } from "react";

import { Label } from "@vidcastx/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";

import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { LanguagePicker } from "#app/features/settings/components/defaults/language-picker";
import { CheckRow } from "#app/features/settings/components/shared/check-row";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { languageLabel } from "#app/features/settings/utils/language-name";
import { aiPatch, aiValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { AiDefaultsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("ai");

/** The server's languages, or the organization's own. */
function LanguageSource({
  own,
  serverLanguages,
  disabled,
  onChange,
}: {
  own: boolean;
  serverLanguages: readonly string[];
  disabled: boolean;
  onChange: (own: boolean) => void;
}) {
  const id = useId();
  const server = serverLanguages.map((tag) => languageLabel(tag)).join(", ");
  return (
    <RadioGroup
      aria-labelledby={`${id}-label`}
      value={own ? "own" : "server"}
      disabled={disabled}
      onValueChange={(next) => {
        onChange(next === "own");
      }}
    >
      <p id={`${id}-label`} className="text-foreground text-sm font-medium">
        Translate captions into
      </p>
      <Label className="flex items-start gap-3">
        <RadioGroupItem value="server" className="mt-0.5" />
        <span className="flex flex-col">
          <span>The languages of this server</span>
          <span className="text-muted-foreground font-normal">{server === "" ? "None are set" : server}</span>
        </span>
      </Label>
      <Label className="flex items-start gap-3">
        <RadioGroupItem value="own" className="mt-0.5" />
        <span>Our own choice</span>
      </Label>
    </RadioGroup>
  );
}

export function AiSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const form = useAppForm({
    defaultValues: aiValues(settings),
    validators: { onSubmit: AiDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(aiPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="What AI makes of each new video, when it is set up on this server. Limits and instructions are on the AI page."
    >
      <SectionForm>
        <form.Field name="aiEnabled">
          {(field) => (
            <SwitchRow
              title="Run AI on new videos"
              description="Off: no transcript, captions, chapters, summary or search by meaning."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={(state) => [state.values.aiEnabled, state.values.ownLanguages] as const}>
          {([enabled, own]) => (
            <>
              <div role="group" aria-label="Make" className="flex flex-col gap-3">
                <p className="text-foreground text-sm font-medium">Make</p>
                <form.Field name="aiCaptions">
                  {(field) => (
                    <CheckRow
                      label="Transcript and captions"
                      description="Everything else needs the transcript."
                      checked={field.state.value}
                      disabled={!enabled}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="aiChapters">
                  {(field) => (
                    <CheckRow
                      label="Chapters"
                      checked={field.state.value}
                      disabled={!enabled}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="aiSummary">
                  {(field) => (
                    <CheckRow
                      label="Summary"
                      checked={field.state.value}
                      disabled={!enabled}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="aiTranslation">
                  {(field) => (
                    <CheckRow
                      label="Captions in other languages"
                      checked={field.state.value}
                      disabled={!enabled}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
              </div>
              <form.Field name="ownLanguages">
                {(field) => (
                  <LanguageSource
                    own={field.state.value}
                    serverLanguages={settings.instanceDefaults.captionLanguages}
                    disabled={!enabled}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              {own && enabled ? (
                <div className="pl-7">
                  <form.Field name="captionLanguages">
                    {(field) => (
                      <LanguagePicker
                        value={field.state.value}
                        errors={field.state.meta.errors}
                        onChange={field.handleChange}
                      />
                    )}
                  </form.Field>
                </div>
              ) : null}
            </>
          )}
        </form.Subscribe>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
