import type { AllVideosFilters } from "#app/features/library/utils/library-view";
import {
  ACCESS_FILTER_LABELS,
  CREATED_RANGE_LABELS,
  VIDEO_TYPE_LABELS,
} from "#app/features/library/utils/library-view";
import { STATUS_LABELS } from "#app/features/videos";

/** The parts of the filters that narrow the list; the text search is its own box. */
export const NO_FILTERS = {
  status: undefined,
  created: "any",
  tag: undefined,
  access: undefined,
  type: undefined,
} as const satisfies Partial<AllVideosFilters>;

export interface ActiveFilter {
  key: keyof typeof NO_FILTERS;
  /** `Status: Failed`, for the chip that removes it. */
  label: string;
}

/** The filters that are on, in the order the Filters panel shows them. */
export function activeFilters(filters: AllVideosFilters): ActiveFilter[] {
  const entries: (ActiveFilter | null)[] = [
    filters.status ? { key: "status", label: `Status: ${STATUS_LABELS[filters.status]}` } : null,
    filters.created === "any" ? null : { key: "created", label: `Added: ${CREATED_RANGE_LABELS[filters.created]}` },
    filters.type ? { key: "type", label: `Type: ${VIDEO_TYPE_LABELS[filters.type]}` } : null,
    filters.tag ? { key: "tag", label: `Tag: ${filters.tag}` } : null,
    filters.access ? { key: "access", label: ACCESS_FILTER_LABELS[filters.access] } : null,
  ];
  return entries.filter((entry) => entry !== null);
}
