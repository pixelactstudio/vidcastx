// @vitest-environment jsdom
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { AllVideosFilters } from "#app/features/library/utils/library-view";
import { AllVideosPage } from "#app/features/library/components/all-videos-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const ROUTES = ["/videos/$videoId", "/library"];
const LIST = "/api/v1/videos";

const DEFAULTS: AllVideosFilters = {
  page: 1,
  limit: 20,
  status: undefined,
  created: "any",
  q: undefined,
  tag: undefined,
  access: undefined,
  type: undefined,
  view: "list",
};

/** Holds the filters in state, the way the route holds them in the URL. */
function Harness({ initial = DEFAULTS }: { initial?: AllVideosFilters }) {
  const [filters, setFilters] = useState(initial);
  return (
    <AllVideosPage
      filters={filters}
      onFiltersChange={(change) => {
        setFilters((current) => ({ ...current, ...change }));
      }}
    />
  );
}

function fakeListServer(count: number) {
  const videos = Array.from({ length: count }, (_, index) =>
    videoDetail({ id: `vid_${String(index + 1)}`, title: `Episode ${String(index + 1)}` }),
  );
  return (
    installFakeApi()
      .on("GET", LIST, ({ query }) => {
        const page = Number(query.get("page") ?? "1");
        const limit = Number(query.get("limit") ?? "20");
        const status = query.get("status");
        const matching = status ? videos.filter((video) => video.status === status) : videos;
        return reply({
          page,
          limit,
          total: matching.length,
          storedBytes: 0,
          nextCursor: null,
          videos: matching.slice((page - 1) * limit, page * limit),
        });
      })
      .on(
        "GET",
        "/api/v1/folders/browse",
        reply({ folders: [], videos: [], pinnedVideos: [], nextCursor: null, videoCount: 0 }),
      )
      // The tag filter lists the organization's tags.
      .on("GET", "/api/v1/videos/tags", reply({ tags: [] }))
      // The bulk bar offers the organization's playlists.
      .on("GET", "/api/v1/playlists", reply({ playlists: [] }))
  );
}

describe("All videos page", () => {
  test("lists a page of videos and steps to the next", async () => {
    const api = fakeListServer(23);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });

    expect(await screen.findByRole("link", { name: /Episode 1$/ })).toBeVisible();
    expect(screen.getByText("23 videos")).toBeVisible();
    const pages = within(screen.getByRole("navigation", { name: "Pages" }));
    expect(pages.getByText("Showing 1–20 of 23")).toBeVisible();
    expect(pages.getByRole("button", { name: "Previous" })).toBeDisabled();

    await user.click(pages.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("link", { name: /Episode 21/ })).toBeVisible();
    expect(pages.getByText("Showing 21–23 of 23")).toBeVisible();
    expect(pages.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("page")).toBe("2");
  });

  test("sends the filters to the API and offers to clear them", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await screen.findByRole("link", { name: /Episode 1$/ });

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Status" }), "failed");
    expect(await screen.findByText("No videos match these filters")).toBeVisible();
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("status")).toBe("failed");

    await user.click(screen.getByRole("button", { name: "Clear filters", hidden: true }));
    expect(await screen.findByRole("link", { name: /Episode 1$/ })).toBeVisible();
    const last = api.requestsTo("GET", LIST).at(-1);
    expect(last?.query.get("status")).toBeNull();
  });

  test("searches titles, IDs and tags once typing stops", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await screen.findByRole("link", { name: /Episode 1$/ });

    await user.type(screen.getByRole("searchbox", { name: "Search titles, IDs and tags" }), " pricing ");

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("q")).toBe("pricing");
    });
  });

  test("shows each filter as a chip that removes it", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness initial={{ ...DEFAULTS, type: "live", created: "30d" }} />, {
      paths: ROUTES,
    });
    expect(screen.getByRole("button", { name: "Filters · 2" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Remove filter Type: Live recording" }));

    expect(screen.queryByRole("button", { name: /Type: Live recording/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Added: Last 30 days/ })).toBeVisible();
    await waitFor(() => {
      const last = api.requestsTo("GET", LIST).findLast((request) => request.query.get("limit") === "20");
      expect(last?.query.get("type")).toBeNull();
      expect(last?.query.get("createdAfter")).not.toBeNull();
    });
  });

  test("limits the list to a creation window", async () => {
    const api = fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await screen.findByRole("link", { name: /Episode 1$/ });

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Added" }), "7d");

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("createdAfter")).not.toBeNull();
    });
  });

  test("changes the page size and goes back to the first page", async () => {
    const api = fakeListServer(60);
    const { user } = await renderInApp(<Harness initial={{ ...DEFAULTS, page: 2 }} />, { paths: ROUTES });
    expect(await screen.findByText("Showing 21–40 of 60")).toBeVisible();

    await user.selectOptions(screen.getByRole("combobox", { name: "Rows per page" }), "50");

    expect(await screen.findByText("Showing 1–50 of 60")).toBeVisible();
    const last = api.requestsTo("GET", LIST).at(-1);
    expect(last?.query.get("page")).toBe("1");
    expect(last?.query.get("limit")).toBe("50");
  });

  test("switches to the grid and selects videos for a bulk action", async () => {
    fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await screen.findByRole("link", { name: /Episode 1$/ });

    await user.click(screen.getByRole("radio", { name: "Grid view" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "List view" }));
    await user.click(screen.getByRole("checkbox", { name: "Select all videos" }));
    expect(within(screen.getByRole("toolbar", { name: "Selected videos" })).getByText("2 selected")).toBeVisible();
  });

  test("says when the organization has no videos yet", async () => {
    fakeListServer(0);
    await renderInApp(<Harness />, { paths: ROUTES });

    expect(await screen.findByText("No videos yet")).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Pages" })).not.toBeInTheDocument();
  });

  test("filters by tag and by accessibility", async () => {
    const api = fakeListServer(3).on("GET", "/api/v1/videos/tags", reply({ tags: [{ tag: "onboarding", count: 2 }] }));
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await screen.findByRole("option", { name: "onboarding (2)" });
    await user.selectOptions(screen.getByLabelText("Tag"), "onboarding (2)");
    await user.selectOptions(screen.getByLabelText("Accessibility"), "No captions");

    await waitFor(() => {
      const last = api.requestsTo("GET", LIST).at(-1);
      expect(last?.query.get("tag")).toBe("onboarding");
      expect(last?.query.get("captions")).toBe("none");
    });
  });
});
