const NAMES = new Intl.DisplayNames(["en"], { type: "language" });

/** The English name of a language tag, or the tag itself when it has none. */
export function languageLabel(tag: string): string {
  try {
    return NAMES.of(tag) ?? tag;
  } catch (error) {
    // A tag Intl cannot read, stored through the API.
    if (error instanceof RangeError) return tag;
    throw error;
  }
}

/** Languages offered for translated captions; an organization may hold others through the API. */
const OFFERED = [
  "ar",
  "bg",
  "bn",
  "ca",
  "cs",
  "cy",
  "da",
  "de",
  "el",
  "en",
  "es",
  "et",
  "eu",
  "fa",
  "fi",
  "fr",
  "ga",
  "he",
  "hi",
  "hr",
  "hu",
  "id",
  "is",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "ms",
  "nb",
  "nl",
  "pl",
  "pt",
  "pt-BR",
  "ro",
  "ru",
  "sk",
  "sl",
  "sr",
  "sv",
  "sw",
  "ta",
  "th",
  "tr",
  "uk",
  "ur",
  "vi",
  "zh",
  "zh-Hant",
];

/** What the list offers: the usual languages and the ones already chosen, by name. */
export function languageOptions(chosen: readonly string[]): { tag: string; label: string }[] {
  return [...new Set([...OFFERED, ...chosen])]
    .map((tag) => ({ tag, label: languageLabel(tag) }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}
