import type { AllVideosFilters } from "#app/features/library/utils/library-view";

/** The parts of the filters that narrow the list besides the title search, at their open values. */
export const NO_FILTERS = {
  status: undefined,
  created: "any",
  externalId: undefined,
  review: undefined,
  tag: undefined,
  access: undefined,
  type: undefined,
} as const satisfies Partial<AllVideosFilters>;

const KEYS = ["status", "created", "externalId", "review", "tag", "access", "type"] as const;

/** Whether anything but the title search narrows the list. */
export function isNarrowed(filters: AllVideosFilters): boolean {
  return KEYS.some((key) => filters[key] !== NO_FILTERS[key]);
}
