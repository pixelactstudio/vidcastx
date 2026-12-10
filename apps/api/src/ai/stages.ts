import type { AiCapabilities, AiConfig } from "./config";

/**
 * Pipeline stages, in run order. Each is one `ai_job` row (`type`), except
 * `translate`: one row per target language, its `params.language`.
 */
export const AI_STAGES = ["transcribe", "generate_metadata", "embed", "translate"] as const;
export type AiStage = (typeof AI_STAGES)[number];

/** The stages a full run performs with the configured providers. */
export function plannedStages(capabilities: AiCapabilities): AiStage[] {
  if (!capabilities.transcription) return [];
  return [
    "transcribe",
    ...(capabilities.insights ? (["generate_metadata"] as const) : []),
    ...(capabilities.embeddings ? (["embed"] as const) : []),
    ...(capabilities.autoTranslation ? (["translate"] as const) : []),
  ];
}

export function isAiStage(type: string): type is AiStage {
  return (AI_STAGES as readonly string[]).includes(type);
}

/** Provider name recorded on a stage's `ai_job` row: the one the configuration selects. */
export function stageProvider(stage: AiStage, config: AiConfig): string {
  switch (stage) {
    case "generate_metadata":
    case "translate": {
      // Both stages are planned only when an LLM is configured.
      if (!config.llm) throw new Error(`${stage} has no LLM configured`);
      return config.llm.provider;
    }
    case "transcribe":
    case "embed": {
      return "openai-compatible";
    }
  }
}
