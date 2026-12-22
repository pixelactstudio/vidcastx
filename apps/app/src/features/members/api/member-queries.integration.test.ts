// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";

import { memberListQueryOptions } from "#app/features/members/api/member-queries";
import { ApiError } from "#app/lib/api-error";
import { failure, installFakeApi, reply } from "#app/test/fake-api";

const MEMBERS = "/api/v1/organization/members";

describe("memberListQueryOptions", () => {
  test("sends the search, the role and the page", async () => {
    const api = installFakeApi().on("GET", MEMBERS, reply({ members: [], total: 0, organizationTotal: 120 }));

    const list = await new QueryClient().fetchQuery(
      memberListQueryOptions("org_1", { page: 2, q: "mira", role: "member", sort: undefined }),
    );

    expect(list.organizationTotal).toBe(120);
    expect(Object.fromEntries(api.requests[0]?.query ?? [])).toEqual({ page: "2", q: "mira", role: "member" });
  });

  test("rejects with the API's error", async () => {
    installFakeApi().on("GET", MEMBERS, failure(403, "You are not a member of this organization"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await expect(client.fetchQuery(memberListQueryOptions("org_1", { page: 1 }))).rejects.toThrow(ApiError);
  });
});
