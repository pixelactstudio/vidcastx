import type { AiSettings } from "#app/features/settings/utils/ai-settings";
import { Microphone01, SearchLg, Stars01, Translate01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";

import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { SettingsSection } from "#app/components/settings-section";

const JOBS = [
  { key: "transcription", label: "Transcription", icon: Microphone01 },
  { key: "insights", label: "Chapters, summary and tags", icon: Stars01 },
  { key: "translation", label: "Caption translation", icon: Translate01 },
  { key: "embeddings", label: "Semantic search", icon: SearchLg },
] as const;

const API_NAMES = { anthropic: "Anthropic API", "openai-compatible": "OpenAI-compatible endpoint" } as const;

/** Which models do the work, set for the whole server. */
export function ServerSection({ models }: { models: AiSettings["models"] }) {
  return (
    <SettingsSection
      title="On this server"
      description="Set by your server administrator. Shown so you know where your data goes."
    >
      <ul aria-label="Models on this server" className="flex flex-col">
        {JOBS.map(({ key, label, icon }) => {
          const model = models[key];
          return (
            <ListRow
              key={key}
              wrap
              lead={<IconTile small icon={icon} />}
              title={label}
              description={model ? `${model.model} · ${API_NAMES[model.provider]}` : undefined}
              end={<Badge variant={model ? "success" : "secondary"}>{model ? "Set up" : "Not set up"}</Badge>}
            />
          );
        })}
      </ul>
    </SettingsSection>
  );
}
