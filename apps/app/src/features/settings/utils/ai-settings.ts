import type { Treaty } from "@elysiajs/eden";

import type {
  AiExtractionValues,
  AiLimitsValues,
  AiOutputsValues,
} from "#app/features/settings/validator/ai-settings-schema";
import type { api } from "#app/lib/api";

type AiApi = (typeof api.api.v1)["ai"];

/** The organization's AI settings as the API returns them. */
export type AiSettings = Treaty.Data<AiApi["settings"]["get"]>;
/** What `PATCH /v1/ai/settings` takes. */
export type AiSettingsPatch = NonNullable<Parameters<AiApi["settings"]["patch"]>[0]>;
/** One month of AI usage. */
export type AiUsage = Treaty.Data<AiApi["usage"]["get"]>;

const blankToNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

export function limitsValues(settings: AiSettings): AiLimitsValues {
  return {
    monthlyMinutesLimit: settings.monthlyMinutesLimit === null ? "" : String(settings.monthlyMinutesLimit),
    monthlyCostLimitUsd: settings.monthlyCostLimitUsd === null ? "" : String(settings.monthlyCostLimitUsd),
  };
}

export function limitsPatch(values: AiLimitsValues): AiSettingsPatch {
  const minutes = blankToNull(values.monthlyMinutesLimit);
  const dollars = blankToNull(values.monthlyCostLimitUsd);
  return {
    monthlyMinutesLimit: minutes === null ? null : Number(minutes),
    monthlyCostLimitUsd: dollars === null ? null : Number(dollars),
  };
}

export function outputsValues(settings: AiSettings): AiOutputsValues {
  return {
    tagsEnabled: settings.tagsEnabled,
    instructions: settings.instructions ?? "",
    keywords: settings.keywords,
  };
}

export function outputsPatch(values: AiOutputsValues): AiSettingsPatch {
  return {
    tagsEnabled: values.tagsEnabled,
    instructions: blankToNull(values.instructions),
    keywords: values.keywords,
  };
}

export function extractionValues(settings: AiSettings): AiExtractionValues {
  return {
    extractionPrompt: settings.extractionPrompt ?? "",
    extractionSchema: settings.extractionSchema ? JSON.stringify(settings.extractionSchema, null, 2) : "",
  };
}

function jsonObject(text: string): Record<string, unknown> | null {
  if (text.trim() === "") return null;
  const parsed: unknown = JSON.parse(text);
  // The form's schema accepted only an object, so anything else is a bug upstream.
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new TypeError("The extraction schema is not a JSON object");
  }
  return Object.fromEntries(Object.entries(parsed));
}

export function extractionPatch(values: AiExtractionValues): AiSettingsPatch {
  return {
    extractionPrompt: blankToNull(values.extractionPrompt),
    extractionSchema: jsonObject(values.extractionSchema),
  };
}

/** A dollar amount as people read it: `$0.42`, `$1,250.00`; below a cent, `<$0.01`. */
export function formatUsd(amount: number): string {
  if (amount > 0 && amount < 0.01) return "<$0.01";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

/** Seconds of audio as minutes with one decimal: `12.5 min`. */
export function formatMinutes(seconds: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(seconds / 60)} min`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

/** The names of the answer's fields, for those who read the question but cannot change it. */
export function answerFields(schema: AiSettings["extractionSchema"]): string {
  const properties = schema && "properties" in schema ? schema.properties : null;
  return typeof properties === "object" && properties !== null ? Object.keys(properties).join(", ") : "";
}

const STAGE_NAMES: Record<string, string> = {
  transcribe: "Transcript and captions",
  generate_metadata: "Chapters and summary",
  generate_tags: "Tags",
  extract: "Answers to your question",
  embed: "Search index",
  translate: "Translation",
};

export function usageStageName(stage: string): string {
  return STAGE_NAMES[stage] ?? stage;
}
