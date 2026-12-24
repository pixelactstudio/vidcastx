/** What one form of a settings page tells the page's save bar. */
export interface SavePartState {
  /** The section as the save bar names it. */
  name: string;
  dirty: boolean;
  /** Fields with an error. */
  invalid: number;
  saving: boolean;
  /** Resolves to whether nothing is left to save. */
  save: () => Promise<boolean>;
  reset: () => void;
}

export interface SaveSummary {
  /** The sections with changes, in page order. */
  changed: string[];
  /** The sections with a field that is not right. */
  wrong: string[];
  invalid: number;
  saving: boolean;
}

export const NOTHING_TO_SAVE: SaveSummary = { changed: [], wrong: [], invalid: 0, saving: false };

export function summarizeParts(parts: Iterable<SavePartState>): SaveSummary {
  const all = [...parts];
  return {
    changed: all.filter((part) => part.dirty).map((part) => part.name),
    wrong: all.filter((part) => part.invalid > 0).map((part) => part.name),
    invalid: all.reduce((sum, part) => sum + part.invalid, 0),
    saving: all.some((part) => part.saving),
  };
}

export function sameSummary(a: SaveSummary, b: SaveSummary): boolean {
  return (
    a.invalid === b.invalid &&
    a.saving === b.saving &&
    a.changed.join(",") === b.changed.join(",") &&
    a.wrong.join(",") === b.wrong.join(",")
  );
}

const COUNTS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

function joinNames(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  return names.length < 2 ? last : `${names.slice(0, -1).join(", ")} and ${last}`;
}

/** The save bar's sentence: what is being saved, wrong or failed, else `message`. */
export function saveMessage(
  summary: SaveSummary,
  { failed, listSections, message }: { failed: boolean; listSections: boolean; message: string },
): string {
  if (summary.saving) {
    const where = listSections && summary.changed.length > 0 ? ` in ${joinNames(summary.changed)}` : "";
    return `Saving your changes${where}.`;
  }
  if (summary.invalid > 0) {
    const subject =
      listSections && summary.changed.length > 0 ? `Changes in ${joinNames(summary.changed)} are` : "Your changes are";
    const count = COUNTS[summary.invalid] ?? String(summary.invalid);
    return `${subject} not saved. ${count} ${summary.invalid === 1 ? "field is" : "fields are"} not right yet.`;
  }
  if (failed) {
    const subject = listSections ? `Changes in ${joinNames(summary.changed)}` : "Some changes";
    return `${subject} could not be saved. They are still here.`;
  }
  return message;
}

/** What is said before leaving a page with changes. */
export function lostMessage(summary: SaveSummary, listSections: boolean): string {
  const where = listSections && summary.changed.length > 0 ? ` in ${joinNames(summary.changed)}` : "";
  return `Your changes${where} are lost.`;
}

/** What `form.Subscribe` reads for the save bar. */
export function formStatus(state: {
  isDefaultValue: boolean;
  isSubmitting: boolean;
  fieldMeta: Record<string, { errors: unknown[] } | undefined>;
}) {
  return {
    dirty: !state.isDefaultValue,
    saving: state.isSubmitting,
    invalid: Object.values(state.fieldMeta).filter((meta) => (meta?.errors.length ?? 0) > 0).length,
  };
}

/** How the save bar saves and drops a form's changes. */
export function formSave(form: {
  handleSubmit: () => Promise<void>;
  reset: () => void;
  state: { isDefaultValue: boolean };
}) {
  return {
    save: async () => {
      await form.handleSubmit();
      return form.state.isDefaultValue;
    },
    reset: () => {
      form.reset();
    },
  };
}
