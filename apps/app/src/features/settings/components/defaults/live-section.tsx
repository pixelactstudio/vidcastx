import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { SettingsSection } from "#app/components/settings-section";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { SelectField } from "#app/features/settings/components/shared/select-field";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";
import { UnitField } from "#app/features/settings/components/shared/unit-field";
import { defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { RECORDING_VISIBILITY_OPTIONS } from "#app/features/settings/constants/media-options";
import { useSaveSettings } from "#app/features/settings/hooks/use-save-settings";
import { livePatch, liveValues } from "#app/features/settings/utils/organization-defaults";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { LiveDefaultsSchema } from "#app/features/settings/validator/organization-defaults-schema";

const SECTION = defaultsSection("live");

const LATENCY_OPTIONS = [
  { value: "standard", label: "Standard", hint: "6 to 10 seconds behind." },
  { value: "low", label: "Low", hint: "2 to 4 seconds behind. Not possible with live captions." },
] as const;

/** The number typed into a box; NaN while it is empty, which the schema refuses. */
const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));
const toText = (value: number) => (Number.isNaN(value) ? "" : String(value));

export function LiveSection({ settings }: { settings: OrganizationSettings }) {
  const save = useSaveSettings();
  const dvrMaxMinutes = Math.floor(settings.instanceDefaults.liveDvrMaxSeconds / 60);
  const form = useAppForm({
    defaultValues: liveValues(settings),
    validators: { onSubmit: LiveDefaultsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(livePatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      id={SECTION.id}
      title={SECTION.label}
      description="What a new live stream starts with. Each stream can still change it."
    >
      <SectionForm>
        <form.Field name="liveLatency">
          {(field) => (
            <RadioCards
              id="live-latency"
              label="Latency"
              className="sm:grid-cols-2"
              value={field.state.value}
              onChange={field.handleChange}
              options={LATENCY_OPTIONS}
            />
          )}
        </form.Field>
        {dvrMaxMinutes > 0 ? (
          <form.Field
            name="liveDvrWindowMinutes"
            validators={{
              onSubmit: ({ value }) =>
                value > dvrMaxMinutes
                  ? { message: `This server allows up to ${String(dvrMaxMinutes)} minutes.` }
                  : undefined,
            }}
          >
            {(field) => (
              <UnitField
                label="Viewers can go back"
                unit="minutes"
                description={`0 turns it off. This server allows up to ${String(dvrMaxMinutes)} minutes.`}
                value={toText(field.state.value)}
                errors={field.state.meta.errors}
                onBlur={field.handleBlur}
                onChange={(text) => {
                  field.handleChange(toNumber(text));
                }}
              />
            )}
          </form.Field>
        ) : null}
        <form.Field name="liveReconnectWindowSeconds">
          {(field) => (
            <UnitField
              label="Wait for the encoder"
              unit="seconds"
              description="How long it may be gone before the session ends. Up to 1,800."
              value={toText(field.state.value)}
              errors={field.state.meta.errors}
              onBlur={field.handleBlur}
              onChange={(text) => {
                field.handleChange(toNumber(text));
              }}
            />
          )}
        </form.Field>
        <form.Field name="liveRecordingEnabled">
          {(field) => (
            <SwitchRow
              title="Record each session as a video"
              description="The recording lands in the folder of the stream."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="liveRecordingVisibility">
          {(field) => (
            <SelectField
              label="Visibility of recordings"
              value={field.state.value}
              options={RECORDING_VISIBILITY_OPTIONS}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Field name="liveCaptionsEnabled">
          {(field) => (
            <SwitchRow
              title="Live captions"
              description="A stream created with live captions always gets standard latency."
              checked={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        <form.Subscribe selector={formStatus}>
          {(status) => <SavePart name={SECTION.part} {...status} {...formSave(form)} />}
        </form.Subscribe>
      </SectionForm>
    </SettingsSection>
  );
}
