import { MAX_EXTRACTION_PROMPT_CHARS } from "@server/ai/extraction";
import { t } from "elysia";

export const ErrorResponse = t.Object({ error: t.String() });

export const BackfillBody = t.Optional(
  t.Object({
    limit: t.Optional(
      t.Integer({ minimum: 1, maximum: 500, default: 100, description: "Most videos to queue in this call" }),
    ),
  }),
);

export const BackfillResponse = t.Object({
  queued: t.Integer({ description: "Videos queued by this call" }),
  more: t.Boolean({ description: "More videos are waiting: call again once these are processed" }),
});

/** Most characters of the organization's own instructions. */
const MAX_INSTRUCTIONS_CHARS = 2000;

function limitsObject(description: string) {
  return t.Object(
    {
      monthlyMinutes: t.Nullable(t.Integer({ description: "Minutes of audio transcribed per month; null: no limit" })),
      monthlyCostUsd: t.Nullable(t.Number({ description: "Estimated spend in US dollars per month; null: no limit" })),
    },
    { description },
  );
}

const ServerModel = t.Nullable(
  t.Object({
    provider: t.Union([t.Literal("anthropic"), t.Literal("openai-compatible")]),
    model: t.String(),
  }),
);

const settingsFields = {
  tagsEnabled: t.Boolean({
    description: "Tag every video with up to 10 keywords from its transcript. Needs an LLM on the server. Default off.",
  }),
  instructions: t.Nullable(
    t.String({
      maxLength: MAX_INSTRUCTIONS_CHARS,
      description:
        "Extra instructions for chapters, summary and tags, such as a tone, an audience or terms to use. `null` or empty: none.",
    }),
  ),
  keywords: t.Array(t.String({ minLength: 1, maxLength: 60 }), {
    maxItems: 100,
    description:
      "Names and terms the AI should know and spell right, such as products and people. Passed to speech-to-text providers that take a prompt, and to the chapters, summary, tags and translation prompts.",
  }),
  extractionPrompt: t.Nullable(
    t.String({
      maxLength: MAX_EXTRACTION_PROMPT_CHARS,
      description:
        "What to extract from every transcript, such as the speakers and products named. Set to run the extraction stage; `null` or empty turns it off.",
    }),
  ),
  extractionSchema: t.Nullable(
    t.Record(t.String(), t.Unknown(), {
      description:
        'JSON Schema of the extraction\'s result: an object whose properties are objects, arrays (`items`, optional `maxItems`), strings (optional `enum`), numbers, integers or booleans, each with an optional `description`. Every property is always present. `null`: `{ "answer": string }`.',
    }),
  ),
  monthlyMinutesLimit: t.Nullable(
    t.Integer({
      minimum: 0,
      maximum: 10_000_000,
      description: "Most minutes of audio transcribed per calendar month (UTC). `null`: the server's limit, if any.",
    }),
  ),
  monthlyCostLimitUsd: t.Nullable(
    t.Number({
      minimum: 0,
      maximum: 10_000_000,
      description:
        "Most estimated AI spend in US dollars per calendar month (UTC). `null`: the server's limit, if any.",
    }),
  ),
};

/** What `PATCH /v1/ai/settings` takes: any subset. */
export const UpdateAiSettingsBody = t.Partial(t.Object(settingsFields));

export const AiSettingsResponse = t.Object({
  ...settingsFields,
  serverLimits: limitsObject(
    "The server's limits per organization (`AI_MONTHLY_*`); the organization's own may only be lower.",
  ),
  effectiveLimits: limitsObject("The limits in force: the lower of each pair."),
  available: t.Object(
    {
      tags: t.Boolean({ description: "The server can generate tags (an LLM is configured)" }),
      extraction: t.Boolean({ description: "The server can run an extraction (an LLM is configured)" }),
    },
    { description: "What the server's AI configuration allows" },
  ),
  models: t.Object(
    { transcription: ServerModel, insights: ServerModel, translation: ServerModel, embeddings: ServerModel },
    { description: "The model behind each job on this server; `null` when that job is not configured" },
  ),
  updatedAt: t.Date(),
});

const UsageTotals = {
  runs: t.Integer({ description: "Stage runs that spent anything" }),
  audioSeconds: t.Integer({ description: "Seconds of audio sent to speech-to-text" }),
  inputTokens: t.Integer({ description: "Tokens the models read" }),
  outputTokens: t.Integer({ description: "Tokens the models wrote" }),
  estimatedCostUsd: t.Number({ description: "Estimated cost in US dollars, from the server's unit prices" }),
};

export const AiUsageQuery = t.Object({
  month: t.Optional(
    t.String({
      pattern: String.raw`^\d{4}-\d{2}$`,
      description: "Calendar month (UTC) as `YYYY-MM`; default this month",
    }),
  ),
});

export const AiUsageResponse = t.Object({
  month: t.String({ description: "`YYYY-MM`" }),
  periodStart: t.String({ description: "Start of the month (ISO 8601, UTC)" }),
  periodEnd: t.String({ description: "Start of the next month (ISO 8601, UTC)" }),
  ...UsageTotals,
  byStage: t.Array(t.Object({ stage: t.String(), ...UsageTotals })),
  limits: limitsObject("The limits in force"),
  limitReached: t.Union([t.Literal("minutes"), t.Literal("cost"), t.Null()], {
    description: "The limit the month's usage reached. In the current month, new AI runs are refused until the next.",
  }),
  priced: t.Object(
    {
      stt: t.Boolean(),
      llm: t.Boolean(),
      embeddings: t.Boolean(),
    },
    { description: "Which parts have a unit price on the server; an unpriced part counts as free" },
  ),
});
