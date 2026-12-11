/**
 * Whisper's language table: the names `verbose_json` reports, mapped to the
 * ISO 639 code. Covers every language Whisper detects, so a transcript is
 * never labelled `und` because of the name alone.
 */
const WHISPER_LANGUAGES: Readonly<Record<string, string>> = {
  afrikaans: "af",
  albanian: "sq",
  amharic: "am",
  arabic: "ar",
  armenian: "hy",
  assamese: "as",
  azerbaijani: "az",
  bashkir: "ba",
  basque: "eu",
  belarusian: "be",
  bengali: "bn",
  bosnian: "bs",
  breton: "br",
  bulgarian: "bg",
  burmese: "my",
  cantonese: "yue",
  castilian: "es",
  catalan: "ca",
  chinese: "zh",
  croatian: "hr",
  czech: "cs",
  danish: "da",
  dutch: "nl",
  english: "en",
  estonian: "et",
  faroese: "fo",
  finnish: "fi",
  flemish: "nl",
  french: "fr",
  galician: "gl",
  georgian: "ka",
  german: "de",
  greek: "el",
  gujarati: "gu",
  "haitian creole": "ht",
  haitian: "ht",
  hausa: "ha",
  hawaiian: "haw",
  hebrew: "he",
  hindi: "hi",
  hungarian: "hu",
  icelandic: "is",
  indonesian: "id",
  italian: "it",
  japanese: "ja",
  javanese: "jw",
  kannada: "kn",
  kazakh: "kk",
  khmer: "km",
  korean: "ko",
  lao: "lo",
  latin: "la",
  latvian: "lv",
  letzeburgesch: "lb",
  lingala: "ln",
  lithuanian: "lt",
  luxembourgish: "lb",
  macedonian: "mk",
  malagasy: "mg",
  malay: "ms",
  malayalam: "ml",
  maltese: "mt",
  mandarin: "zh",
  maori: "mi",
  marathi: "mr",
  moldavian: "ro",
  moldovan: "ro",
  mongolian: "mn",
  myanmar: "my",
  nepali: "ne",
  norwegian: "no",
  nynorsk: "nn",
  occitan: "oc",
  panjabi: "pa",
  pashto: "ps",
  persian: "fa",
  polish: "pl",
  portuguese: "pt",
  punjabi: "pa",
  pushto: "ps",
  romanian: "ro",
  russian: "ru",
  sanskrit: "sa",
  serbian: "sr",
  shona: "sn",
  sindhi: "sd",
  sinhala: "si",
  sinhalese: "si",
  slovak: "sk",
  slovenian: "sl",
  somali: "so",
  spanish: "es",
  sundanese: "su",
  swahili: "sw",
  swedish: "sv",
  tagalog: "tl",
  tajik: "tg",
  tamil: "ta",
  tatar: "tt",
  telugu: "te",
  thai: "th",
  tibetan: "bo",
  turkish: "tr",
  turkmen: "tk",
  ukrainian: "uk",
  urdu: "ur",
  uzbek: "uz",
  valencian: "ca",
  vietnamese: "vi",
  welsh: "cy",
  yiddish: "yi",
  yoruba: "yo",
};

/** Whisper's `jw` is Javanese; BCP 47 says `jv`. */
const BCP47_FIXES: Readonly<Record<string, string>> = { jw: "jv" };

/**
 * A BCP 47 language tag for the provider's language label: a 2 or 3 letter
 * code (`en`, `yue`) or a region-qualified one (`pt-BR`) as is, a Whisper
 * language name (`Thai`) through Whisper's table, else `und`.
 */
export function normalizeLanguage(raw: string | undefined): string {
  const value = raw?.trim() ?? "";
  const lower = value.toLowerCase();
  if (/^[a-z]{2,3}$/.test(lower)) return BCP47_FIXES[lower] ?? lower;
  const tagged = /^([a-z]{2,3})[-_]([a-z]{2}|\d{3})$/i.exec(value);
  if (tagged?.[1] && tagged[2]) return `${tagged[1].toLowerCase()}-${tagged[2].toUpperCase()}`;
  const code = WHISPER_LANGUAGES[lower];
  return code ? (BCP47_FIXES[code] ?? code) : "und";
}

/** The ISO 639 code speech-to-text APIs take as a `language` hint: the primary subtag of a BCP 47 tag. */
export function sttLanguageHint(tag: string): string {
  const primary = tag.split("-")[0]?.toLowerCase() ?? tag;
  // Whisper still names Javanese `jw`.
  return primary === "jv" ? "jw" : primary;
}
