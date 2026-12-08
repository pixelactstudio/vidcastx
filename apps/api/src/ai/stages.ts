import type { AiCapabilities, AiConfig } from "./config";

/** Pipeline stages, in run order. Each is one `ai_job` row (`type`). */
export const AI_STAGES = ["transcribe", "generate_metadata", "embed"] as const;
export type AiStage = (typeof AI_STAGES)[number];

/** The stages a run performs with the configured providers. */
export function plannedStages(capabilities: AiCapabilities): AiStage[] {
  if (!capabilities.transcription) return [];
  return [
    "transcribe",
    ...(capabilities.insights ? (["generate_metadata"] as const) : []),
    ...(capabilities.embeddings ? (["embed"] as const) : []),
  ];
}

export function isAiStage(type: string): type is AiStage {
  return (AI_STAGES as readonly string[]).includes(type);
}

/** Provider name recorded on a stage's `ai_job` row: the one the configuration selects. */
export function stageProvider(stage: AiStage, config: AiConfig): string {
  switch (stage) {
    case "generate_metadata": {
      // plannedStages only plans this stage when an LLM is configured.
      if (!config.llm) throw new Error("generate_metadata has no LLM configured");
      return config.llm.provider;
    }
    case "transcribe":
    case "embed": {
      return "openai-compatible";
    }
  }
}

/** Where a video's captions file is stored. */
export function captionsStorageKey(orgId: string, videoId: string, language: string): string {
  return `captions/${orgId}/${videoId}/${language}.vtt`;
}

/** Human label for a caption track ("English"), from an ISO 639-1 code. */
export function languageLabel(language: string): string {
  if (language === "und") return "Captions";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
  } catch (error) {
    if (error instanceof RangeError) return language;
    throw error;
  }
}
