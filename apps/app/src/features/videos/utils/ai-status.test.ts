import { describe, expect, it } from "vitest";

import { aiRunCostLabel, aiStageLabel, aiStatusLabel, canRerunAi, languageName, transcriptOrigin } from "./ai-status";

describe("canRerunAi", () => {
  const base = { videoStatus: "ready", aiStatus: "completed", canManage: true } as const;

  it("allows a manager to re-run a finished run", () => {
    expect(canRerunAi(base)).toBe(true);
    expect(canRerunAi({ ...base, aiStatus: "failed" })).toBe(true);
    expect(canRerunAi({ ...base, aiStatus: "none" })).toBe(true);
  });

  it("is refused for members", () => {
    expect(canRerunAi({ ...base, canManage: false })).toBe(false);
  });

  it("waits for the video to be ready", () => {
    expect(canRerunAi({ ...base, videoStatus: "processing" })).toBe(false);
  });

  it("is refused while a run is in progress or when AI is off", () => {
    expect(canRerunAi({ ...base, aiStatus: "pending" })).toBe(false);
    expect(canRerunAi({ ...base, aiStatus: "processing" })).toBe(false);
    expect(canRerunAi({ ...base, aiStatus: "disabled" })).toBe(false);
  });
});

describe("transcriptOrigin", () => {
  it("says what the transcript was made from", () => {
    expect(transcriptOrigin({ source: "speech", language: "en", confidence: 96 })).toBe(
      "Transcribed from English · 96% confidence",
    );
    expect(transcriptOrigin({ source: "speech", language: "en", confidence: null })).toBe("Transcribed from English");
    expect(transcriptOrigin({ source: "captions", language: "en", confidence: null })).toBe(
      "From the English captions",
    );
  });
});

describe("aiStatusLabel", () => {
  it("describes every status", () => {
    expect(aiStatusLabel("disabled")).toContain("not configured");
    expect(aiStatusLabel("completed")).toContain("ready");
  });
});

describe("aiStageLabel", () => {
  it("names each stage, and a translation by its language", () => {
    expect(aiStageLabel({ stage: "transcribe", language: null })).toBe("Transcript and captions");
    expect(aiStageLabel({ stage: "embed", language: null })).toBe("Search index");
    expect(aiStageLabel({ stage: "translate", language: "es" })).toBe("Spanish captions");
    expect(aiStageLabel({ stage: "translate", language: "pt-BR" })).toBe("Brazilian Portuguese captions");
    expect(aiStageLabel({ stage: "translate", language: null })).toBe("Translation");
    expect(aiStageLabel({ stage: "generate_tags", language: null })).toBe("Tags");
    expect(aiStageLabel({ stage: "extract", language: null })).toBe("Answers to your question");
  });
});

describe("aiRunCostLabel", () => {
  it("sums the priced stages", () => {
    expect(aiRunCostLabel([{ estimatedCostUsd: 0.25 }, { estimatedCostUsd: null }, { estimatedCostUsd: 1.5 }])).toBe(
      "Estimated cost: $1.75",
    );
  });

  it("says when the run cost less than a cent", () => {
    expect(aiRunCostLabel([{ estimatedCostUsd: 0.004 }])).toBe("Estimated cost: under $0.01");
  });

  it("shows nothing when no stage was priced", () => {
    expect(aiRunCostLabel([{ estimatedCostUsd: null }, { estimatedCostUsd: 0 }])).toBeNull();
    expect(aiRunCostLabel([])).toBeNull();
  });
});

describe("languageName", () => {
  it("falls back to the tag when it is not a valid language", () => {
    expect(languageName("fr")).toBe("French");
    expect(languageName("x")).toBe("x");
  });
});
