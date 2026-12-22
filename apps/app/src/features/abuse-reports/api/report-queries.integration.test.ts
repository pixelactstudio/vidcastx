// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";

import {
  REPORT_PAGE_SIZE,
  reportPageQueryOptions,
  reportQueryOptions,
} from "#app/features/abuse-reports/api/report-queries";
import { installFakeApi, reply } from "#app/test/fake-api";

describe("abuse report queries", () => {
  test("page through one state, or through all of them", async () => {
    const api = installFakeApi().on("GET", "/api/v1/reports", reply({ open: 0, reports: [], total: 0, more: false }));
    const client = new QueryClient();

    await client.fetchQuery(reportPageQueryOptions("org_1", "dismissed", 2));
    await client.fetchQuery(reportPageQueryOptions("org_1", "all", 1));

    const limit = String(REPORT_PAGE_SIZE);
    expect(api.requests.map((request) => Object.fromEntries(request.query))).toEqual([
      { page: "2", limit, status: "dismissed" },
      { page: "1", limit },
    ]);
  });

  test("read one report", async () => {
    installFakeApi().on("GET", "/api/v1/reports/:id", (_request, { id }) => reply({ id, otherReports: 2 }));
    const report = await new QueryClient().fetchQuery(reportQueryOptions("org_1", "rpt_1"));
    expect(report).toMatchObject({ id: "rpt_1", otherReports: 2 });
  });
});
