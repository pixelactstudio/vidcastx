import type { AiSettings } from "#app/features/settings/utils/ai-settings";
import { Fact, FactList } from "#app/components/facts";
import { SettingsSection } from "#app/components/settings-section";
import { answerFields, formatCount, formatUsd } from "#app/features/settings/utils/ai-settings";

const NARROW = "max-md:[--fact-label:8rem]!";

/** The same settings as text, for those who may only read them. */
export function AiReadView({ settings }: { settings: AiSettings }) {
  const { monthlyMinutesLimit: minutes, monthlyCostLimitUsd: cost } = settings;
  return (
    <>
      <SettingsSection title="Monthly limits" description="Only owners and admins can change these.">
        <FactList labelWidth={208} lines className={NARROW}>
          <Fact label="Audio">{minutes === null ? "No limit" : `${formatCount(minutes)} minutes`}</Fact>
          <Fact label="Estimated cost">{cost === null ? "No limit" : formatUsd(cost)}</Fact>
        </FactList>
      </SettingsSection>
      <SettingsSection title="Tags and instructions">
        <FactList labelWidth={208} lines className={NARROW}>
          <Fact label="AI tags">{settings.tagsEnabled ? "On" : "Off"}</Fact>
          <Fact label="Instructions">{settings.instructions ?? "None"}</Fact>
          <Fact label="Keywords">{settings.keywords.join(", ") || "None"}</Fact>
        </FactList>
      </SettingsSection>
      <SettingsSection title="Your question">
        <FactList labelWidth={208} lines className={NARROW}>
          <Fact label="Question">{settings.extractionPrompt ?? "None"}</Fact>
          <Fact label="Fields of the answer">
            {answerFields(settings.extractionSchema) || "One answer in free text"}
          </Fact>
        </FactList>
      </SettingsSection>
    </>
  );
}
