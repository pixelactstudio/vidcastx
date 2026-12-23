import { describe, expect, it } from "vitest";

import { formStatus, lostMessage, saveMessage, summarizeParts } from "#app/features/settings/utils/save-form";

const part = { dirty: false, invalid: 0, saving: false, save: () => Promise.resolve(true), reset: () => undefined };

describe("summarizeParts", () => {
  it("names the changed and the wrong sections", () => {
    expect(
      summarizeParts([
        { ...part, name: "Media", dirty: true },
        { ...part, name: "AI" },
        { ...part, name: "Retention", dirty: true, invalid: 1 },
      ]),
    ).toEqual({ changed: ["Media", "Retention"], wrong: ["Retention"], invalid: 1, saving: false });
  });
});

describe("saveMessage", () => {
  const summary = { changed: ["Media", "Retention"], wrong: ["Retention"], invalid: 1, saving: false };
  const plain = { failed: false, listSections: true, message: "You have changes that are not saved." };

  it("counts the fields that are not right", () => {
    expect(saveMessage(summary, plain)).toBe(
      "Changes in Media and Retention are not saved. One field is not right yet.",
    );
    expect(saveMessage({ ...summary, invalid: 2 }, { ...plain, listSections: false })).toBe(
      "Your changes are not saved. Two fields are not right yet.",
    );
  });

  it("says which sections could not be saved", () => {
    expect(saveMessage({ ...summary, invalid: 0, changed: ["Watermark"] }, { ...plain, failed: true })).toBe(
      "Changes in Watermark could not be saved. They are still here.",
    );
  });

  it("says what is being saved", () => {
    expect(saveMessage({ ...summary, saving: true }, plain)).toBe("Saving your changes in Media and Retention.");
    expect(saveMessage({ ...summary, saving: true }, { ...plain, listSections: false })).toBe("Saving your changes.");
  });

  it("is the page's own sentence otherwise", () => {
    expect(saveMessage({ ...summary, invalid: 0 }, plain)).toBe("You have changes that are not saved.");
  });
});

describe("lostMessage", () => {
  const summary = { changed: ["Media"], wrong: [], invalid: 0, saving: false };

  it("names the sections of a long page", () => {
    expect(lostMessage(summary, true)).toBe("Your changes in Media are lost.");
    expect(lostMessage(summary, false)).toBe("Your changes are lost.");
  });
});

describe("formStatus", () => {
  it("counts the fields with errors", () => {
    expect(
      formStatus({
        isDefaultValue: false,
        isSubmitting: false,
        fieldMeta: { a: { errors: ["no"] }, b: { errors: [] }, c: undefined },
      }),
    ).toEqual({ dirty: true, saving: false, invalid: 1 });
  });
});
