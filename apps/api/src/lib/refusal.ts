import { t } from "elysia";

/** Codes a client may act on; the message beside them is for people and may change. */
export const REFUSAL_CODES = {
  /** 403: the caller is limited to some folders and this is not filed by folder. */
  fullLibraryRequired: "full_library_required",
  /** 404: the server runs without this feature. */
  featureOff: "feature_off",
} as const;

/** An error body of a route whose refusals can carry a code. */
export const CodedErrorResponse = t.Object({
  error: t.String(),
  code: t.Optional(t.String({ description: "A stable name of the reason, on refusals a client may act on" })),
});
