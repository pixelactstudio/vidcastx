/**
 * What the fake AI providers answer for every clip, shared by the fake server
 * (`fake-services.ts`) and the tests that check what the product made of it.
 */

/** Spoken text of every clip, as the fake speech-to-text hears it (seconds). */
export const FAKE_TRANSCRIPT = [
  { start: 0, end: 3, text: "Welcome to the Vidcastx system test." },
  { start: 3, end: 6, text: "Today we look at orange penguins on the ice." },
  { start: 6, end: 8, text: "Thanks for watching, goodbye." },
] as const;

/** The chapters the fake Claude places on that transcript. */
export const FAKE_CHAPTERS = [
  { start_seconds: 0, title: "Welcome" },
  { start_seconds: 3, title: "Orange penguins" },
  { start_seconds: 6, title: "Goodbye" },
] as const;

/** Clips must be at least this long for every chapter to fit (chapters past the end are dropped). */
export const CLIP_SECONDS = 8;
