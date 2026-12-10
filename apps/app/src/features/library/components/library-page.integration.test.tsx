// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { LibraryPage } from "#app/features/library/components/library-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const BROWSE = "/api/v1/folders/browse";
const ROUTES = ["/videos/$videoId", "/library"];

/** One page of the root folder: `titles`, then `nextCursor`. */
function page(titles: string[], nextCursor: string | null) {
  return reply({
    folder: null,
    ancestors: [],
    folders: [],
    pinnedFolders: [],
    pinnedVideos: [],
    videos: titles.map((title, index) =>
      videoDetail({ id: `vid_${title.replaceAll(" ", "")}${String(index)}`, title }),
    ),
    nextCursor,
    videoCount: 3,
  });
}

/** A root folder whose videos come one page at a time: the first page, then the rest after `cursor=next`. */
function fakeLibrary() {
  return installFakeApi().on("GET", BROWSE, ({ query }) => {
    if (query.get("cursor") === "next") return page(["Third clip"], null);
    if (query.get("q") === "third") return page(["Third clip"], null);
    return page(["First clip", "Second clip"], "next");
  });
}

function renderLibrary() {
  return renderInApp(
    <LibraryPage folderId={null} view="grid" onViewChange={vi.fn()} sort="newest" onSortChange={vi.fn()} />,
    { paths: ROUTES },
  );
}

describe("Library page", () => {
  test("loads the first page of videos and the rest on request", async () => {
    const api = fakeLibrary();
    const { user } = await renderLibrary();

    expect(await screen.findByText("First clip")).toBeVisible();
    expect(screen.getByText("Showing 2 of 3 videos")).toBeVisible();
    expect(screen.queryByText("Third clip")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load more videos" }));

    expect(await screen.findByText("Third clip")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Load more videos" })).not.toBeInTheDocument();
    const queries = api.requestsTo("GET", BROWSE).map((request) => request.query);
    expect(queries[0]?.get("limit")).toBe("50");
    expect(queries[0]?.get("sort")).toBe("newest");
    expect(queries.at(-1)?.get("cursor")).toBe("next");
  });

  test("asks the API to search titles", async () => {
    const api = fakeLibrary();
    const { user } = await renderLibrary();
    await screen.findByText("First clip");

    await user.type(screen.getByRole("searchbox"), "third");

    await waitFor(() => {
      expect(api.requestsTo("GET", BROWSE).some((request) => request.query.get("q") === "third")).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByText("First clip")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Third clip")).toBeVisible();
  });
});
