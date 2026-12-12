import type { AiCapabilities, AiConfig } from "./config";

/**
 * Pipeline stages, in run order. Each is one `ai_job` row (`type`), except
 * `translate`: one row per target language, its `params.language`. Tags and
 * the extraction read the summary when chapters and summary ran first.
 */
export const AI_STAGES = ["transcribe", "generate_metadata", "generate_tags", "extract", "embed", "translate"] as const;
export type AiStage = (typeof AI_STAGES)[number];

/** The stages a full run can perform with the configured providers, before the organization's settings. */
export function plannedStages(capabilities: AiCapabilities): AiStage[] {
  if (!capabilities.transcription) return [];
  return [
    "transcribe",
    ...(capabilities.insights ? (["generate_metadata"] as const) : []),
    ...(capabilities.tags ? (["generate_tags"] as const) : []),
    ...(capabilities.extraction ? (["extract"] as const) : []),
    ...(capabilities.embeddings ? (["embed"] as const) : []),
    ...(capabilities.autoTranslation ? (["translate"] as const) : []),
  ];
}

export function isAiStage(type: string): type is AiStage {
  return (AI_STAGES as readonly string[]).includes(type);
}

/** What a stage is billed by: audio minutes, LLM tokens or embedding tokens (AI-18). */
export type StageMeter = "stt" | "llm" | "embeddings";

export function stageMeter(stage: AiStage): StageMeter {
  switch (stage) {
    case "transcribe": {
      return "stt";
    }
    case "embed": {
      return "embeddings";
    }
    case "generate_metadata":
    case "generate_tags":
    case "extract":
    case "translate": {
      return "llm";
    }
  }
}

/** Provider name recorded on a stage's `ai_job` row: the one the configuration selects. */
export function stageProvider(stage: AiStage, config: AiConfig): string {
  if (stageMeter(stage) !== "llm") return "openai-compatible";
  // LLM stages are planned only when an LLM is configured.
  if (!config.llm) throw new Error(`${stage} has no LLM configured`);
  return config.llm.provider;
}

/** The model a stage uses, recorded with its usage; null when its provider is not configured. */
export function stageModel(stage: AiStage, config: AiConfig): string | null {
  switch (stageMeter(stage)) {
    case "stt": {
      return config.stt?.model ?? null;
    }
    case "embeddings": {
      return config.embeddings?.model ?? null;
    }
    case "llm": {
      return config.llm?.model ?? null;
    }
  }
}
