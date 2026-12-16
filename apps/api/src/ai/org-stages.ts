import type { OrgDefaults } from "@server/modules/v1/organization-settings/service";

import type { AiCapabilities } from "./config";
import type { OrgAiExtras } from "./org-settings";
import type { AiStage } from "./stages";

/**
 * The stages a run performs for one organization: what the configured
 * providers can do, narrowed by the organization's AI settings. Every stage
 * reads the transcript, so with AI or captions off nothing runs. Chapters
 * and the summary come from one LLM call, which runs when either is on.
 * Tags and the extraction run only when the organization turned them on
 * (Settings → AI).
 */
export function orgStages(
  capabilities: AiCapabilities,
  ai: OrgDefaults["ai"],
  extras: Pick<OrgAiExtras, "tags" | "extraction">,
): AiStage[] {
  if (!capabilities.transcription || !ai.enabled || !ai.captions) return [];
  const translate = capabilities.translation && ai.translation && ai.captionLanguages.length > 0;
  return [
    "transcribe",
    ...(capabilities.insights && (ai.chapters || ai.summary) ? (["generate_metadata"] as const) : []),
    ...(capabilities.tags && extras.tags ? (["generate_tags"] as const) : []),
    ...(capabilities.extraction && extras.extraction ? (["extract"] as const) : []),
    ...(capabilities.embeddings ? (["embed"] as const) : []),
    ...(translate ? (["translate"] as const) : []),
  ];
}
