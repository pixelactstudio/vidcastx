import { z } from "zod";

export const SEARCH_MAX_LENGTH = 500;

/** The search box. Mirrors the API's limits on `q`. */
export const SearchFormSchema = z.object({
  q: z.string().trim().min(1, "Enter something to search for").max(SEARCH_MAX_LENGTH, "Use at most 500 characters"),
});

/** The `q` search parameter of `/search`; anything unusable shows the empty search page. */
export const SearchParamSchema = z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional().catch(undefined);
