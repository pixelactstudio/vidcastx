import { normalizeLanguage, sttLanguageHint } from "@server/ai/languages";
import { describe, expect, it } from "vitest";

describe("transcript languages (AI-05)", () => {
  it("knows every Whisper language name, not only the common ones", () => {
    expect(normalizeLanguage("Welsh")).toBe("cy");
    expect(normalizeLanguage("swahili")).toBe("sw");
    expect(normalizeLanguage("Haitian Creole")).toBe("ht");
    expect(normalizeLanguage("javanese")).toBe("jv");
  });

  it("keeps codes and region tags", () => {
    expect(normalizeLanguage("en")).toBe("en");
    expect(normalizeLanguage("yue")).toBe("yue");
    expect(normalizeLanguage("pt_br")).toBe("pt-BR");
  });

  it("says `und` only for what it cannot read", () => {
    expect(normalizeLanguage("Klingon")).toBe("und");
    expect(normalizeLanguage(undefined)).toBe("und");
  });

  it("gives speech-to-text the primary subtag as its hint (AI-06)", () => {
    expect(sttLanguageHint("pt-BR")).toBe("pt");
    expect(sttLanguageHint("jv")).toBe("jw");
  });
});
