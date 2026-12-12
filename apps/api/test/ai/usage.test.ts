import { NO_PRICES } from "@server/ai/config";
import {
  costMicros,
  formatMonth,
  hasUsage,
  limitReached,
  monthBounds,
  monthOf,
  parseMonth,
  pricesSet,
  usageOf,
} from "@server/ai/usage";
import { describe, expect, it } from "vitest";

const prices = {
  sttPerMinute: 0.006,
  llmInputPerMillionTokens: 3,
  llmOutputPerMillionTokens: 15,
  embeddingsPerMillionTokens: 0.02,
};

describe("usageOf", () => {
  it("splits the token total into what the model read and wrote", () => {
    expect(usageOf({ tokensUsed: 1500, outputTokens: 300, audioSeconds: null })).toEqual({
      audioSeconds: 0,
      inputTokens: 1200,
      outputTokens: 300,
    });
  });

  it("counts a total without a split as input, and rounds audio up to whole seconds", () => {
    expect(usageOf({ tokensUsed: 800, outputTokens: null, audioSeconds: 90.2 })).toEqual({
      audioSeconds: 91,
      inputTokens: 800,
      outputTokens: 0,
    });
  });

  it("never counts more output than the total, nor anything negative", () => {
    expect(usageOf({ tokensUsed: 100, outputTokens: 500, audioSeconds: -3 })).toEqual({
      audioSeconds: 0,
      inputTokens: 0,
      outputTokens: 100,
    });
    expect(hasUsage(usageOf({ tokensUsed: null, outputTokens: null, audioSeconds: null }))).toBe(false);
  });
});

describe("costMicros", () => {
  it("prices audio by the minute", () => {
    // 10 minutes at $0.006 = $0.06
    expect(costMicros("stt", { audioSeconds: 600, inputTokens: 0, outputTokens: 0 }, prices)).toBe(60_000);
  });

  it("prices LLM input and output separately", () => {
    // 1M in at $3 + 100k out at $15 = $4.50
    expect(costMicros("llm", { audioSeconds: 0, inputTokens: 1_000_000, outputTokens: 100_000 }, prices)).toBe(
      4_500_000,
    );
  });

  it("prices embeddings by every token", () => {
    expect(costMicros("embeddings", { audioSeconds: 0, inputTokens: 500_000, outputTokens: 0 }, prices)).toBe(10_000);
  });

  it("counts an unpriced part as free", () => {
    expect(costMicros("llm", { audioSeconds: 0, inputTokens: 5000, outputTokens: 5000 }, NO_PRICES)).toBe(0);
    expect(pricesSet(NO_PRICES)).toEqual({ stt: false, llm: false, embeddings: false });
    expect(pricesSet({ ...NO_PRICES, llmOutputPerMillionTokens: 1 })).toEqual({
      stt: false,
      llm: true,
      embeddings: false,
    });
  });
});

describe("usage months", () => {
  it("reads and writes YYYY-MM", () => {
    expect(parseMonth("2026-12")).toEqual({ year: 2026, month: 12 });
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth("2026-00")).toBeNull();
    expect(parseMonth("26-1")).toBeNull();
    expect(formatMonth({ year: 2027, month: 1 })).toBe("2027-01");
  });

  it("takes the month in UTC, and bounds it by the next one", () => {
    expect(monthOf(new Date("2026-12-31T23:59:59Z"))).toEqual({ year: 2026, month: 12 });
    expect(monthBounds({ year: 2026, month: 12 })).toEqual({
      start: new Date("2026-12-01T00:00:00Z"),
      end: new Date("2027-01-01T00:00:00Z"),
    });
  });
});

describe("limitReached", () => {
  const usage = { runs: 4, audioSeconds: 600, inputTokens: 0, outputTokens: 0, costMicros: 2_000_000 };

  it("is null with no limits or under them", () => {
    expect(limitReached(usage, { monthlyMinutes: null, monthlyCostCents: null })).toBeNull();
    expect(limitReached(usage, { monthlyMinutes: 11, monthlyCostCents: 201 })).toBeNull();
  });

  it("names the limit reached, minutes first", () => {
    expect(limitReached(usage, { monthlyMinutes: 10, monthlyCostCents: 200 })).toBe("minutes");
    expect(limitReached(usage, { monthlyMinutes: 60, monthlyCostCents: 200 })).toBe("cost");
    expect(limitReached(usage, { monthlyMinutes: 0, monthlyCostCents: null })).toBe("minutes");
  });
});
