import { searchLibrary } from "@server/ai/search";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

const SearchQuery = t.Object({
  q: t.String({ minLength: 1, maxLength: 500, description: "What to look for" }),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, default: 10 })),
});

const SearchResponse = t.Object({
  mode: t.Union([t.Literal("semantic"), t.Literal("text")], {
    description: "`semantic` with embeddings configured, else `text` (titles and transcripts)",
  }),
  results: t.Array(
    t.Object({
      videoId: t.String(),
      title: t.String(),
      playbackId: t.String(),
      startSeconds: t.Number({ description: "Where the match starts; seek the player here" }),
      endSeconds: t.Nullable(t.Number()),
      snippet: t.Nullable(t.String({ description: "The matching transcript text; null for a title match" })),
      score: t.Nullable(t.Number({ description: "Cosine similarity, semantic mode only" })),
    }),
  ),
});

const ErrorResponse = t.Object({ error: t.String() });

/** `GET /v1/search?q=` across the organization's library. */
export const searchController = new Elysia({ prefix: "/search", name: "search-controller" })
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function searchVideos({ query, principal }) {
      return searchLibrary(principal.orgId, query.q.trim(), query.limit ?? 10);
    },
    {
      detail: operation("Search", "Search the library", {
        description:
          "Finds moments in the organization's videos (trash excluded). With embeddings configured, results are transcript passages ranked by meaning, each with the second to jump to; otherwise titles and transcripts are matched as text.",
      }),
      query: SearchQuery,
      response: { 200: SearchResponse, 400: ErrorResponse, 401: ErrorResponse },
    },
  );
