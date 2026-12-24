import { z } from "zod";

export const SEARCH_MAX_LENGTH = 500;

/** The search box. Mirrors the API's limits on `q`. */
export const SearchFormSchema = z.object({
  q: z.string().trim().min(1, "Enter something to search for").max(SEARCH_MAX_LENGTH, "Use at most 500 characters"),
});

/** The `q` search parameter of `/search`; anything unusable shows the empty search page. */
export const SearchParamSchema = z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional().catch(undefined);

/** What a search looks in, as the API names it. */
export const SEARCH_SCOPES = ["titles", "transcripts", "chapters"] as const;
export type SearchScope = (typeof SEARCH_SCOPES)[number];

/** The `in` parameter of `/search`: one scope, or nothing for all of them. */
export const SearchScopeSchema = z.enum(SEARCH_SCOPES).optional().catch(undefined);

/** `match=text` looks for the words themselves; without it the API also matches by meaning where it can. */
export const SearchMatchSchema = z.literal("text").optional().catch(undefined);
