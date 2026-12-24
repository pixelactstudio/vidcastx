import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiOrgSettings } from "@vidcastx/database/schema/ai-schema";

import type { AiLimits } from "./config";
import type { ExtractionNode } from "./extraction-schema";
import { aiConfig, aiServerLimits } from "./config";
import { extractionNode } from "./extraction";
import { parseExtractionSchema } from "./extraction-schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Where the settings are read: the shared pool, or a transaction the caller is in. */
type Executor = typeof db | Transaction;

export type AiOrgSettingsRow = typeof aiOrgSettings.$inferSelect;
export type AiOrgSettingsPatch = Partial<Omit<AiOrgSettingsRow, "orgId" | "createdAt" | "updatedAt">>;

async function findRow(executor: Executor, orgId: string): Promise<AiOrgSettingsRow | undefined> {
  const [row] = await executor.select().from(aiOrgSettings).where(eq(aiOrgSettings.orgId, orgId)).limit(1);
  return row;
}

/** An organization's AI settings, created with the column defaults the first time they are asked for. */
export async function loadAiOrgSettings(orgId: string, executor: Executor = db): Promise<AiOrgSettingsRow> {
  const existing = await findRow(executor, orgId);
  if (existing) return existing;
  // Two first reads at once: one inserts, the other finds its row.
  await executor.insert(aiOrgSettings).values({ orgId }).onConflictDoNothing();
  const created = await findRow(executor, orgId);
  if (!created) throw new Error(`AI settings of organization ${orgId} could not be created`);
  return created;
}

/** The lower of two limits, where null is no limit. */
function lower(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/** The limits in force for an organization: its own, never above the server's. */
export function effectiveLimits(
  row: Pick<AiOrgSettingsRow, "monthlyMinutesLimit" | "monthlyCostLimitCents">,
  server: AiLimits,
): AiLimits {
  return {
    monthlyMinutes: lower(row.monthlyMinutesLimit, server.monthlyMinutes),
    monthlyCostCents: lower(row.monthlyCostLimitCents, server.monthlyCostCents),
  };
}

/** What the tags and extraction stages of one organization's runs need. */
export interface OrgAiExtras {
  tags: boolean;
  /** For the chapters, summary and tags prompts: the organization's instructions, its keywords included. */
  instructions: string | null;
  /** Names and terms, for transcription and translation. */
  keywords: string[];
  extraction: { prompt: string; schema: ExtractionNode } | null;
}

function withKeywordLine(instructions: string | null, keywords: readonly string[]): string | null {
  if (keywords.length === 0) return instructions;
  const line = `Names and terms this organization uses; spell them exactly: ${keywords.join(", ")}.`;
  return instructions ? `${instructions}\n${line}` : line;
}

/** Trimmed, distinct keywords, in the order given. */
function cleanKeywords(keywords: readonly string[]): string[] {
  return [...new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean))];
}

/** The settings a run reads. An extraction whose stored schema no longer checks is off. */
export function extrasFromRow(row: AiOrgSettingsRow): OrgAiExtras {
  const schema = row.extractionPrompt ? extractionNode(row.extractionSchema) : null;
  return {
    tags: row.tagsEnabled,
    instructions: withKeywordLine(row.instructions, row.keywords),
    keywords: row.keywords,
    extraction: row.extractionPrompt && schema ? { prompt: row.extractionPrompt, schema } : null,
  };
}

export async function resolveOrgAiExtras(orgId: string, executor: Executor = db): Promise<OrgAiExtras> {
  return extrasFromRow(await loadAiOrgSettings(orgId, executor));
}

/** Why a change is refused, or null. */
function patchError(patch: AiOrgSettingsPatch): string | null {
  if (patch.extractionSchema !== undefined && patch.extractionSchema !== null) {
    const parsed = parseExtractionSchema(patch.extractionSchema);
    if (!parsed.ok) return `extractionSchema: ${parsed.error}`;
  }
  return null;
}

/** Empty text is no text. */
function blankToNull(value: string | null | undefined): string | null | undefined {
  return typeof value === "string" && value.trim() === "" ? null : value;
}

export const AiOrgSettingsService = {
  get: loadAiOrgSettings,

  /** The server's limits, which an organization's own may only lower. */
  serverLimits(): AiLimits {
    return aiServerLimits(aiConfig());
  },

  /** Apply a partial change; fails when the extraction schema is not one the pipeline supports. */
  async update(orgId: string, patch: AiOrgSettingsPatch) {
    const error = patchError(patch);
    if (error) return { ok: false as const, error };
    const current = await loadAiOrgSettings(orgId);
    if (Object.keys(patch).length === 0) return { ok: true as const, settings: current };
    const [row] = await db
      .update(aiOrgSettings)
      .set({
        ...patch,
        keywords: patch.keywords && cleanKeywords(patch.keywords),
        instructions: blankToNull(patch.instructions),
        extractionPrompt: blankToNull(patch.extractionPrompt),
      })
      .where(eq(aiOrgSettings.orgId, orgId))
      .returning();
    if (!row) throw new Error(`AI settings of organization ${orgId} vanished during the update`);
    return { ok: true as const, settings: row };
  },
};
