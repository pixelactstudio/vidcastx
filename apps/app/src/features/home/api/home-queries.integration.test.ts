// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";

import { homeQueryOptions } from "#app/features/home/api/home-queries";
import { installFakeApi, reply } from "#app/test/fake-api";

describe("homeQueryOptions", () => {
  test("reads the home page in one request", async () => {
    const home = { attention: null, inProgress: { count: 0, items: [] }, liveNow: null };
    const api = installFakeApi().on("GET", "/api/v1/home", reply(home));

    expect(await new QueryClient().fetchQuery(homeQueryOptions("org_1"))).toEqual(home);
    expect(api.requests).toHaveLength(1);
  });
});
