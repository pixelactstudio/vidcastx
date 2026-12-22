// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";

import { liveStreamListQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { installFakeApi, reply } from "#app/test/fake-api";

describe("liveStreamListQueryOptions", () => {
  test("sends the filters that are set, and the cursor of the next page", async () => {
    const api = installFakeApi().on("GET", "/api/v1/live-streams", (request) =>
      reply({
        page: 1,
        limit: 25,
        total: 2,
        liveStreams: [],
        nextCursor: request.query.has("cursor") ? null : "2.abc",
      }),
    );

    const options = liveStreamListQueryOptions("org_1", { sort: "state", live: true, q: undefined });
    const { pages } = await new QueryClient().fetchInfiniteQuery({ ...options, pages: 3 });

    expect(pages).toHaveLength(2);
    expect(Object.fromEntries(api.requests[0]?.query ?? [])).toEqual({ sort: "state", live: "true", limit: "25" });
    expect(api.requests[1]?.query.get("cursor")).toBe("2.abc");
  });
});
