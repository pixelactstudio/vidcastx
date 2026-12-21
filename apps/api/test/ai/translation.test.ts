import type { TranslationBatch, TranslationProvider } from "@server/ai/types";
import { parseTranslation, TranslationFormatError, translateCues, translationUserPrompt } from "@server/ai/translation";
import { describe, expect, it } from "vitest";

type Reply = (batch: TranslationBatch) => unknown;

/** Every cue's text in upper case, ids kept: a translation that is easy to check. */
const shout: Reply = (batch) => ({ cues: batch.cues.map((cue) => ({ id: cue.id, text: cue.text.toUpperCase() })) });
const dropOne: Reply = (batch) => ({ cues: batch.cues.slice(1) });

/** A provider that answers with `replies` in turn (then `shout`), 100 tokens per call. */
function scriptedProvider(replies: Reply[] = []) {
  const batches: TranslationBatch[] = [];
  const provider: TranslationProvider = {
    name: "fake",
    model: "fake-model",
    translate(batch) {
      batches.push(batch);
      const reply = (replies.shift() ?? shout)(batch);
      return Promise.resolve({ reply: typeof reply === "string" ? reply : JSON.stringify(reply), tokensUsed: 100 });
    },
  };
  return { provider, batches };
}

const TEXTS = ["one", "two", "three", "four", "five"];

describe("parseTranslation", () => {
  it("returns the texts in order when every id is there", () => {
    const reply = JSON.stringify({
      cues: [
        { id: 3, text: "tres" },
        { id: 4, text: "cuatro" },
      ],
    });
    expect(parseTranslation(reply, [3, 4])).toEqual(["tres", "cuatro"]);
  });

  it("refuses a reply that is not JSON, has the wrong shape, drops a cue or reorders them", () => {
    expect(() => parseTranslation("Sure! Here it is", [1])).toThrow(TranslationFormatError);
    expect(() => parseTranslation(JSON.stringify({ translations: [] }), [1])).toThrow(/wrong shape/);
    expect(() => parseTranslation(JSON.stringify({ cues: [{ id: 1, text: "uno" }] }), [1, 2])).toThrow(
      "Expected 2 cues, got 1",
    );
    const swapped = JSON.stringify({
      cues: [
        { id: 2, text: "dos" },
        { id: 1, text: "uno" },
      ],
    });
    expect(() => parseTranslation(swapped, [1, 2])).toThrow("Cue 1 of the reply has id 2, expected 1");
  });
});

describe("translationUserPrompt", () => {
  it("sends the batch as JSON with the language names", () => {
    const prompt: unknown = JSON.parse(
      translationUserPrompt({ sourceLanguage: "en", targetLanguage: "pt-BR", cues: [{ id: 1, text: "Hi" }] }),
    );
    expect(prompt).toEqual({
      source_language: "en",
      source_language_name: "English",
      target_language: "pt-BR",
      target_language_name: "Brazilian Portuguese",
      cues: [{ id: 1, text: "Hi" }],
    });
  });
});

describe("translateCues", () => {
  it("translates in batches, numbering cues across them, and adds up the tokens", async () => {
    const { provider, batches } = scriptedProvider();

    const result = await translateCues(provider, { sourceLanguage: "en", targetLanguage: "es", texts: TEXTS }, 2);

    expect(result).toEqual({ texts: ["ONE", "TWO", "THREE", "FOUR", "FIVE"], tokensUsed: 300 });
    expect(batches.map((batch) => batch.cues.map((cue) => cue.id))).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches[1]).toEqual({
      sourceLanguage: "en",
      targetLanguage: "es",
      cues: [
        { id: 3, text: "three" },
        { id: 4, text: "four" },
      ],
    });
  });

  it("resumes after the batches an earlier attempt saved, and saves after each batch (AI-29)", async () => {
    const { provider, batches } = scriptedProvider();
    const saved: string[][] = [];

    const result = await translateCues(provider, { sourceLanguage: "en", targetLanguage: "es", texts: TEXTS }, 2, {
      done: ["uno", "dos"],
      save: (texts) => {
        saved.push([...texts]);
        return Promise.resolve();
      },
    });

    expect(result.texts).toEqual(["uno", "dos", "THREE", "FOUR", "FIVE"]);
    expect(batches.map((batch) => batch.cues[0]?.id)).toEqual([3, 5]);
    expect(saved).toEqual([["uno", "dos", "THREE", "FOUR"]]);
  });

  it("asks once more for a batch that came back with a cue missing", async () => {
    const { provider, batches } = scriptedProvider([shout, dropOne]);

    const result = await translateCues(provider, { sourceLanguage: "en", targetLanguage: "es", texts: TEXTS }, 3);

    expect(result.texts).toEqual(["ONE", "TWO", "THREE", "FOUR", "FIVE"]);
    expect(batches.map((batch) => batch.cues[0]?.id)).toEqual([1, 4, 4]);
    expect(result.tokensUsed).toBe(300);
  });

  it("fails when the same batch is unusable twice", async () => {
    const { provider, batches } = scriptedProvider([dropOne, () => "not json"]);

    const failure = translateCues(provider, { sourceLanguage: "en", targetLanguage: "es", texts: TEXTS }, 10);

    await expect(failure).rejects.toThrow(TranslationFormatError);
    await expect(failure).rejects.toThrow("fake: model fake-model returned an unusable translation of cues 1-5 twice");
    expect(batches).toHaveLength(2);
  });

  it("keeps the source text of a cue the model left empty", async () => {
    const { provider } = scriptedProvider([
      () => ({
        cues: [
          { id: 1, text: "UNO" },
          { id: 2, text: "  " },
        ],
      }),
    ]);

    const result = await translateCues(provider, { sourceLanguage: "en", targetLanguage: "es", texts: ["one", "♪"] });

    expect(result.texts).toEqual(["UNO", "♪"]);
  });
});

describe("translationUserPrompt with keywords", () => {
  it("lists the names to keep as written", () => {
    const prompt = translationUserPrompt({
      sourceLanguage: "en",
      targetLanguage: "es",
      cues: [{ id: 1, text: "Hi" }],
      keywords: ["Vidcastx"],
    });
    expect(JSON.parse(prompt)).toMatchObject({ keep_as_written: ["Vidcastx"] });
  });
});
