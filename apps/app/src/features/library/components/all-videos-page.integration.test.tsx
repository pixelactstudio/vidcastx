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
  externalId: undefined,
  review: undefined,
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

/** A row's link in the table; the phone's list, which jsdom shows too, has the same. */
async function listed(name: RegExp) {
  return within(await screen.findByRole("table")).findByRole("link", { name });
}

describe("All videos page", () => {
  test("lists a page of videos and steps to the next", async () => {
    const api = fakeListServer(23);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });

    expect(await listed(/Episode 1$/)).toBeVisible();
    const pages = within(screen.getByRole("navigation", { name: "Pages" }));
    expect(pages.getByText("1–20 of 23 videos")).toBeVisible();
    expect(pages.getByRole("button", { name: "Previous" })).toBeDisabled();

    await user.click(pages.getByRole("button", { name: "Next" }));

    expect(await listed(/Episode 21/)).toBeVisible();
    expect(pages.getByText("21–23 of 23 videos")).toBeVisible();
    expect(pages.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("page")).toBe("2");
  });

  test("goes to the last page there is when the address asks for a later one", async () => {
    fakeListServer(23);
    await renderInApp(<Harness initial={{ ...DEFAULTS, page: 9 }} />, { paths: ROUTES });

    expect(await listed(/Episode 23$/)).toBeVisible();
    expect(screen.getByText("21–23 of 23 videos")).toBeVisible();
  });

  test("sends the filters to the API and offers to clear them", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("button", { name: "Status: Any status" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Failed" }));
    expect(await screen.findByText("No videos match these filters")).toBeVisible();
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("status")).toBe("failed");

    await user.click(screen.getAllByRole("button", { name: "Clear filters" }).at(-1) ?? document.body);
    expect(await listed(/Episode 1$/)).toBeVisible();
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("status")).toBeNull();
  });

  test("offers to clear a title search too", async () => {
    fakeListServer(3);
    const { user } = await renderInApp(<Harness initial={{ ...DEFAULTS, q: "pricing" }} />, { paths: ROUTES });
    const search = await screen.findByRole("searchbox", { name: "Search titles" });
    expect(search).toHaveValue("pricing");

    const [inToolbar] = await screen.findAllByRole("button", { name: "Clear filters" });
    await user.click(inToolbar ?? document.body);

    expect(search).toHaveValue("");
  });

  test("searches titles once typing stops, and finds a pasted video ID", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.type(screen.getByRole("searchbox", { name: "Search titles" }), " pricing ");

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("title")).toBe("pricing");
    });
    expect(api.requestsTo("GET", LIST).at(-1)?.query.get("q")).toBeNull();

    await user.clear(screen.getByRole("searchbox", { name: "Search titles" }));
    await user.type(screen.getByRole("searchbox", { name: "Search titles" }), "vid_2");

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("q")).toBe("vid_2");
    });
  });

  test("shows each filter that is on, with a button that takes it off", async () => {
    const api = fakeListServer(3);
    const { user } = await renderInApp(<Harness initial={{ ...DEFAULTS, type: "live", created: "30d" }} />, {
      paths: ROUTES,
    });
    expect(await screen.findByRole("button", { name: "Created: Last 30 days" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Clear the type filter" }));

    expect(screen.getByRole("button", { name: "Type: Any type" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Type: Any type" })).toHaveFocus();
    await waitFor(() => {
      const last = api.requestsTo("GET", LIST).at(-1);
      expect(last?.query.get("type")).toBeNull();
      expect(last?.query.get("createdAfter")).not.toBeNull();
    });
  });

  test("limits the list to a creation window", async () => {
    const api = fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("button", { name: "Created: Any time" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Last 7 days" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("createdAfter")).not.toBeNull();
    });
  });

  test("filters by an external ID", async () => {
    const api = fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("button", { name: "External ID" }));
    await user.type(await screen.findByLabelText("External ID"), "rec_4821");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("externalId")).toBe("rec_4821");
    });

    await user.click(screen.getByRole("button", { name: "Clear External ID: rec_4821" }));
    expect(screen.getByRole("button", { name: "External ID" })).toHaveFocus();
  });

  test("applies an external ID typed in the phone's filter sheet once the field is left", async () => {
    const api = fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.type(await screen.findByLabelText("External ID"), "rec_4821");
    await user.tab();

    await waitFor(() => {
      expect(api.requestsTo("GET", LIST).at(-1)?.query.get("externalId")).toBe("rec_4821");
    });
  });

  test("changes the page size and goes back to the first page", async () => {
    const api = fakeListServer(60);
    const { user } = await renderInApp(<Harness initial={{ ...DEFAULTS, page: 2 }} />, { paths: ROUTES });
    expect(await screen.findByText("21–40 of 60 videos")).toBeVisible();

    await user.selectOptions(screen.getByRole("combobox", { name: "Rows on a page" }), "50");

    expect(await screen.findByText("1–50 of 60 videos")).toBeVisible();
    const last = api.requestsTo("GET", LIST).at(-1);
    expect(last?.query.get("page")).toBe("1");
    expect(last?.query.get("limit")).toBe("50");
  });

  test("switches to the grid and selects videos for a bulk action", async () => {
    fakeListServer(2);
    const { user } = await renderInApp(<Harness />, { paths: ROUTES });
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("radio", { name: "Grid view" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "List view" }));
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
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
    await listed(/Episode 1$/);

    await user.click(screen.getByRole("button", { name: "Tag: Any tag" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "onboarding (2)" }));
    await user.click(screen.getByRole("button", { name: "Accessibility: Any accessibility" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "No captions" }));

    await waitFor(() => {
      const last = api.requestsTo("GET", LIST).at(-1);
      expect(last?.query.get("tag")).toBe("onboarding");
      expect(last?.query.get("captions")).toBe("none");
    });
  });
});
