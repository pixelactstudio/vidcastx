import type { AiOrgSettingsRow } from "@server/ai/org-settings";
import { extrasFromRow } from "@server/ai/org-settings";
import { describe, expect, it } from "vitest";

const row: AiOrgSettingsRow = {
  orgId: "org_1",
  tagsEnabled: true,
  instructions: "Write for engineers.",
  keywords: ["Vidcastx", "Maya Chen"],
  extractionPrompt: null,
  extractionSchema: null,
  monthlyMinutesLimit: null,
  monthlyCostLimitCents: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("an organization's keywords in a run", () => {
  it("join its instructions for the prompts and stay apart for transcription and translation", () => {
    expect(extrasFromRow(row)).toMatchObject({
      instructions:
        "Write for engineers.\nNames and terms this organization uses; spell them exactly: Vidcastx, Maya Chen.",
      keywords: ["Vidcastx", "Maya Chen"],
    });
    expect(extrasFromRow({ ...row, instructions: null, keywords: [] }).instructions).toBeNull();
  });
});
