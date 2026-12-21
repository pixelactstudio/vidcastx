import type { AiConfig } from "@server/ai/config";
import type { AiOrgSettingsPatch, AiOrgSettingsRow } from "@server/ai/org-settings";
import { aiCapabilities, aiConfig, aiServerLimits } from "@server/ai/config";
import { AiOrgSettingsService, effectiveLimits } from "@server/ai/org-settings";
import { scheduleAiBackfill } from "@server/ai/schedule";
import { monthOf, parseMonth } from "@server/ai/usage";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  AiSettingsResponse,
  AiUsageQuery,
  AiUsageResponse,
  BackfillBody,
  BackfillResponse,
  ErrorResponse,
  UpdateAiSettingsBody,
} from "./model";
import { aiUsageReport, presentLimits } from "./usage-report";

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A jsonb column holding an object, or null. */
function jsonObject(value: unknown): Record<string, unknown> | null {
  return isJsonObject(value) ? value : null;
}

/** Which model does each job and over which API, so members know where their data goes. No addresses or keys. */
function presentModels({ stt, llm, embeddings }: AiConfig) {
  const language = llm ? { provider: llm.provider, model: llm.model } : null;
  return {
    transcription: stt ? { provider: "openai-compatible" as const, model: stt.model } : null,
    insights: language,
    translation: language,
    embeddings: embeddings ? { provider: "openai-compatible" as const, model: embeddings.model } : null,
  };
}

/** The stored AI settings as the API returns them: an allowlist, with the limits in force. */
function presentAiSettings(row: AiOrgSettingsRow) {
  const server = aiServerLimits(aiConfig());
  const capabilities = aiCapabilities(aiConfig());
  return {
    tagsEnabled: row.tagsEnabled,
    instructions: row.instructions,
    keywords: row.keywords,
    extractionPrompt: row.extractionPrompt,
    extractionSchema: jsonObject(row.extractionSchema),
    monthlyMinutesLimit: row.monthlyMinutesLimit,
    monthlyCostLimitUsd: row.monthlyCostLimitCents === null ? null : row.monthlyCostLimitCents / 100,
    serverLimits: presentLimits(server),
    effectiveLimits: presentLimits(effectiveLimits(row, server)),
    available: { tags: capabilities.tags, extraction: capabilities.extraction },
    models: presentModels(aiConfig()),
    updatedAt: row.updatedAt,
  };
}

/** `PATCH /v1/ai/settings` as it arrives: the cost limit in dollars. */
interface AiSettingsBody extends Omit<AiOrgSettingsPatch, "monthlyCostLimitCents"> {
  monthlyCostLimitUsd?: number | null;
}

/** The request body as a settings change: dollars become cents. */
function toPatch(body: AiSettingsBody): AiOrgSettingsPatch {
  const { monthlyCostLimitUsd, ...rest } = body;
  return {
    ...rest,
    ...(monthlyCostLimitUsd === undefined
      ? {}
      : { monthlyCostLimitCents: monthlyCostLimitUsd === null ? null : Math.round(monthlyCostLimitUsd * 100) }),
  };
}

const errors = { 401: ErrorResponse, 403: ErrorResponse };

/** Organization-wide AI actions, settings and usage. */
export const aiController = new Elysia({ prefix: "/ai", name: "ai-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .post(
    "/backfill",
    async function backfillAi({ body, principal, status }) {
      const result = await scheduleAiBackfill(principal.orgId, body?.limit ?? 100);
      if (!result.ok) {
        return status(409, {
          error:
            result.reason === "over_limit"
              ? "The organization has reached its monthly AI limit"
              : "AI is not configured on this server",
        });
      }
      return { queued: result.queued, more: result.more };
    },
    {
      requireManager: true,
      detail: operation("Videos", "Run AI on the existing library", {
        description:
          "Queues AI (transcript, captions, chapters, summary, search index) for ready videos that have no transcript yet, oldest first, such as videos uploaded before AI was configured. Videos whose AI is turned off are skipped. The AI worker works through the queue at its own pace; call again while `more` is true. Refused with 409 when AI is not configured or the organization has reached its monthly AI limit. Needs an owner or admin role (API keys qualify).",
      }),
      body: BackfillBody,
      response: { 200: BackfillResponse, 409: ErrorResponse, ...errors },
    },
  )

  .get(
    "/settings",
    async function getAiSettings({ principal }) {
      return presentAiSettings(await AiOrgSettingsService.get(principal.orgId));
    },
    {
      detail: operation("Organization", "Get the organization's AI settings", {
        description:
          "Tags, the organization's own instructions, its structured extraction and its monthly AI limits, with the server's limits and what the server's AI configuration allows. Any member can read them.",
      }),
      response: { 200: AiSettingsResponse, ...errors },
    },
  )

  .patch(
    "/settings",
    async function updateAiSettings({ body, principal, status }) {
      const result = await AiOrgSettingsService.update(principal.orgId, toPatch(body));
      if (!result.ok) return status(400, { error: result.error });
      return presentAiSettings(result.settings);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Update the organization's AI settings", {
        description:
          "Send only what changes; `null` clears a setting. Applies from each video's next AI run. A limit above the server's has no effect: the lower one is in force. Refused with 400 when `extractionSchema` uses something the pipeline does not support. Needs an owner or admin role (API keys qualify).",
      }),
      body: UpdateAiSettingsBody,
      response: { 200: AiSettingsResponse, 400: ErrorResponse, ...errors },
    },
  )

  .get(
    "/usage",
    async function getAiUsage({ query, principal, status }) {
      const month = query.month === undefined ? monthOf(new Date()) : parseMonth(query.month);
      if (!month) return status(400, { error: "month must be YYYY-MM" });
      return aiUsageReport(principal.orgId, month);
    },
    {
      detail: operation("Organization", "Get the organization's AI usage", {
        description:
          "What the organization's AI spent in a calendar month (UTC): stage runs, audio minutes, tokens and the estimated cost from the server's unit prices (`AI_PRICE_*`), in total and by stage, with the limits in force. Once a limit is reached, new AI runs are refused until the next month. Any member can read it.",
      }),
      query: AiUsageQuery,
      response: { 200: AiUsageResponse, 400: ErrorResponse, ...errors },
    },
  );
