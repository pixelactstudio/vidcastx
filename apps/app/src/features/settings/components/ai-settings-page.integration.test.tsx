// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AiSettingsPage } from "#app/features/settings/components/ai-settings-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const SETTINGS = "/api/v1/ai/settings";
const USAGE = "/api/v1/ai/usage";

const stored = {
  tagsEnabled: false,
  instructions: null,
  extractionPrompt: null,
  extractionSchema: null,
  keywords: [],
  monthlyMinutesLimit: null,
  monthlyCostLimitUsd: null,
  serverLimits: { monthlyMinutes: 1000, monthlyCostUsd: null },
  effectiveLimits: { monthlyMinutes: 1000, monthlyCostUsd: null },
  available: { tags: true, extraction: true },
  models: {
    transcription: { provider: "openai-compatible", model: "whisper-large-v3" },
    insights: { provider: "anthropic", model: "claude-test" },
    translation: { provider: "anthropic", model: "claude-test" },
    embeddings: null,
  },
  updatedAt: "2026-12-10T00:00:00.000Z",
};

const totals = { runs: 3, audioSeconds: 1800, inputTokens: 12_000, outputTokens: 800, estimatedCostUsd: 0.42 };

function usage(limitReached: "minutes" | "cost" | null) {
  return {
    month: "2026-12",
    periodStart: "2026-12-01T00:00:00.000Z",
    periodEnd: "2027-01-01T00:00:00.000Z",
    ...totals,
    byStage: [{ stage: "transcribe", ...totals }],
    limits: { monthlyMinutes: 1000, monthlyCostUsd: null },
    limitReached,
    priced: { stt: true, llm: true, embeddings: false },
  };
}

function fakeAiServer(limitReached: "minutes" | "cost" | null = null) {
  return installFakeApi()
    .on("GET", SETTINGS, reply(stored))
    .on("GET", USAGE, reply(usage(limitReached)))
    .on("PATCH", SETTINGS, ({ body }) =>
      reply(typeof body === "object" && body !== null ? { ...stored, ...body } : stored),
    );
}

describe("AI settings page", () => {
  test("shows the month's usage against the limits", async () => {
    fakeAiServer();
    await renderInApp(<AiSettingsPage />, { role: "member" });

    expect(await screen.findByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    const table = within(screen.getByRole("table", { name: "AI usage by part" }));
    expect(table.getByText("Transcript and captions")).toBeInTheDocument();
    expect(await screen.findByText("whisper-large-v3 · OpenAI-compatible endpoint")).toBeInTheDocument();
    expect(screen.getByText("Not set up")).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Audio transcribed" })).toHaveAttribute("aria-valuenow", "3");
    expect(screen.queryByText("The monthly limit is reached")).toBeNull();
  });

  test("warns when the organization reached a limit", async () => {
    fakeAiServer("minutes");
    await renderInApp(<AiSettingsPage />, { role: "admin" });

    expect(await screen.findByText("The monthly limit is reached")).toBeInTheDocument();
  });

  test("saves the limits an admin sets", async () => {
    const api = fakeAiServer();
    const { user } = await renderInApp(<AiSettingsPage />, { role: "admin" });

    await user.type(await screen.findByLabelText("Audio per month"), "600");
    await user.type(screen.getByLabelText("Estimated cost per month"), "12.50");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { monthlyMinutesLimit: 600, monthlyCostLimitUsd: 12.5 },
      ]);
    });
  });

  test("turns tags on with instructions", async () => {
    const api = fakeAiServer();
    const { user } = await renderInApp(<AiSettingsPage />, { role: "owner" });

    await user.click(await screen.findByRole("switch", { name: "AI tags" }));
    await user.type(screen.getByLabelText("Instructions"), "Write for engineers.");
    await user.type(screen.getByLabelText("Keywords"), "HLS{Enter}");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { tagsEnabled: true, instructions: "Write for engineers.", keywords: ["HLS"] },
      ]);
    });
  });

  test("refuses answer fields that are not a JSON object", async () => {
    const api = fakeAiServer();
    const { user } = await renderInApp(<AiSettingsPage />, { role: "owner" });

    await user.type(await screen.findByLabelText("Question"), "Who speaks?");
    await user.click(screen.getByLabelText("Fields of the answer (JSON Schema)"));
    await user.paste("[1, 2]");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter a JSON Schema object, or leave it empty.")).toBeInTheDocument();
    expect(api.requestsTo("PATCH", SETTINGS)).toEqual([]);
  });

  test("shows members the settings as text", async () => {
    fakeAiServer();
    await renderInApp(<AiSettingsPage />, { role: "member" });

    expect(await screen.findByText("Only owners and admins can change these.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Audio per month")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });
});
