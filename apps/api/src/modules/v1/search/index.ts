import type { Principal } from "@server/auth/principal";
import { SEARCH_SCOPES, searchLibrary } from "@server/ai/search";
import { accessControl } from "@server/auth";
import { RateLimiter } from "@server/modules/internal/rate-limiter";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { listFacts } from "../videos/list-facts";

const SearchQuery = t.Object({
  q: t.String({ minLength: 1, maxLength: 500, description: "What to look for" }),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, default: 10 })),
  folderId: t.Optional(t.String({ pattern: "^fld_", description: "Only videos in this folder" })),
  createdAfter: t.Optional(
    t.String({ format: "date-time", description: "Only videos created strictly after this time (ISO 8601)." }),
  ),
  createdBefore: t.Optional(
    t.String({ format: "date-time", description: "Only videos created strictly before this time (ISO 8601)." }),
  ),
  groupBy: t.Optional(
    t.Union([t.Literal("passage"), t.Literal("video")], {
      description: "`video`: only the best match of each video. Default `passage`: every matching moment.",
    }),
  ),
  in: t.Optional(
    t.String({
      pattern: "^(titles|transcripts|chapters)(,(titles|transcripts|chapters))*$",
      description:
        "What to look in, comma-separated: `titles` (titles, descriptions and tags), `transcripts` and `chapters`. Everything by default.",
    }),
  ),
  match: t.Optional(
    t.Union([t.Literal("hybrid"), t.Literal("text")], {
      description: "`text`: only passages containing the words. Default `hybrid`: by meaning too, where configured.",
    }),
  ),
  cursor: t.Optional(t.String({ minLength: 1, maxLength: 64, description: "`nextCursor` from the previous page" })),
});

const SearchResponse = t.Object({
  mode: t.Union([t.Literal("hybrid"), t.Literal("text")], {
    description:
      "`hybrid` with embeddings configured: full-text and meaning matches merged. `text`: titles, descriptions and transcripts matched as text.",
  }),
  results: t.Array(
    t.Object({
      videoId: t.String(),
      title: t.String(),
      playbackId: t.String(),
      createdAt: t.Date({ description: "When the video was created" }),
      duration: t.Nullable(t.Number({ description: "The video's length in seconds" })),
      thumbnailUrl: t.Nullable(t.String({ description: "The video's poster; may expire after an hour" })),
      startSeconds: t.Number({ description: "Where the match starts; seek the player here" }),
      endSeconds: t.Nullable(t.Number()),
      snippet: t.Nullable(
        t.String({ description: "The matching transcript text; null for a title or description match" }),
      ),
      chapter: t.Nullable(t.String({ description: "The matching chapter's title; null for any other match" })),
      score: t.Nullable(t.Number({ description: "Cosine similarity when the passage matched by meaning, else null" })),
    }),
  ),
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page; null on the last one" })),
});

const ErrorResponse = t.Object({ error: t.String() });

/**
 * 60 searches per minute per user or API key: each one may cost an
 * embeddings call, so a script or an unthrottled typeahead cannot run up
 * the provider bill.
 */
export const searchRateLimiter = new RateLimiter({ limit: 60, windowMs: 60_000 });

function principalKey(principal: Principal): string {
  return `${principal.orgId}:${principal.apiKeyId ?? principal.userId ?? "anonymous"}`;
}

/** `GET /v1/search?q=` across the organization's library. */
export const searchController = new Elysia({ prefix: "/search", name: "search-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function searchVideos({ query, principal, status, set }) {
      if (!searchRateLimiter.isAllowed(principalKey(principal))) {
        set.headers["retry-after"] = "60";
        return status(429, { error: "Too many searches. Try again in a minute." });
      }
      const found = await searchLibrary(principal.orgId, query.q.trim(), {
        limit: query.limit ?? 10,
        folderId: query.folderId,
        folderIds: principal.folderIds,
        createdAfter: query.createdAfter ? new Date(query.createdAfter) : undefined,
        createdBefore: query.createdBefore ? new Date(query.createdBefore) : undefined,
        groupBy: query.groupBy,
        scopes: SEARCH_SCOPES.filter((scope) => query.in?.split(",").includes(scope)),
        match: query.match,
        cursor: query.cursor,
      });
      const facts = await listFacts(found.results.map((hit) => hit.videoId));
      // Without facts, the video was deleted since the search found it.
      const results = found.results.flatMap((hit) => {
        const video = facts.get(hit.videoId);
        return video ? [{ ...hit, ...video }] : [];
      });
      return { ...found, results };
    },
    {
      detail: operation("Search", "Search the library", {
        description:
          "Finds videos and moments in the organization's library (trash excluded). Titles, descriptions, tags, chapter titles and transcripts are matched as full text; with embeddings configured, transcript passages are also matched by meaning and both are merged (`mode: hybrid`). Each result carries the second to jump to. Filter by folder and creation time, group by video, and page with `nextCursor`. At most 60 searches per minute per user or API key.",
      }),
      query: SearchQuery,
      response: { 200: SearchResponse, 400: ErrorResponse, 401: ErrorResponse, 429: ErrorResponse },
    },
  );
