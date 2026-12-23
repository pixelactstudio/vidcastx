// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { SearchPage } from "#app/features/search/components/search-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const ROUTES = ["/search", "/videos/$videoId"];

function hit(
  overrides: Partial<{
    videoId: string;
    title: string;
    startSeconds: number;
    snippet: string | null;
    score: number | null;
  }>,
) {
  return {
    videoId: "vid_weekly",
    title: "Weekly sync",
    playbackId: "pb_weekly",
    createdAt: "2026-12-01T10:00:00.000Z",
    duration: 600,
    thumbnailUrl: "https://cdn.example.test/weekly.jpg",
    startSeconds: 0,
    endSeconds: null,
    snippet: null,
    chapter: null,
    score: null,
    ...overrides,
  };
}

function fakeSearchServer(response: {
  mode: "hybrid" | "text";
  results: ReturnType<typeof hit>[];
  nextCursor?: string | null;
}) {
  return installFakeApi().on("GET", "/api/v1/search", reply(response));
}

describe("Search page", () => {
  test("shows each transcript match with the moment it happens and links to that second", async () => {
    const api = fakeSearchServer({
      mode: "hybrid",
      results: [
        hit({
          videoId: "vid_weekly",
          title: "Weekly sync",
          startSeconds: 83.4,
          snippet: "we agreed to ship the beta on Friday",
          score: 0.94,
        }),
        hit({
          videoId: "vid_launch",
          title: "Launch plan",
          startSeconds: 3725,
          snippet: "the beta needs a rollback plan",
        }),
      ],
    });
    await renderInApp(<SearchPage q="beta" />, { paths: ROUTES });

    const weekly = await screen.findByRole("link", { name: /1:23/ });
    expect(weekly).toHaveTextContent("we agreed to ship the beta on Friday");
    expect(weekly).toHaveAttribute("href", "/videos/vid_weekly?t=83");
    expect(screen.getByRole("link", { name: /Launch plan.*1:02:05/ })).toHaveAttribute(
      "href",
      "/videos/vid_launch?t=3725",
    );
    expect(weekly).toHaveTextContent("Dec 1, 2026");
    expect(weekly).toHaveTextContent("10:00");
    expect(weekly.querySelector("img")).toHaveAttribute("src", "https://cdn.example.test/weekly.jpg");
    // The results carry all of it: no request per video.
    expect(api.requests).toHaveLength(1);
    expect(screen.getByText("Matched by words and meaning")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/search").map((request) => Object.fromEntries(request.query))).toEqual([
      { q: "beta", limit: "20" },
    ]);
  });

  test("marks a title match as such and opens the video from the top", async () => {
    fakeSearchServer({ mode: "text", results: [hit({ title: "Beta announcement", startSeconds: 0, snippet: null })] });
    await renderInApp(<SearchPage q="beta" />, { paths: ROUTES });

    const link = await screen.findByRole("link", { name: /Beta announcement/ });
    expect(link).toHaveAttribute("href", "/videos/vid_weekly");
    expect(screen.getByText("Title")).toBeVisible();
  });

  test("offers no way to match where the server matches words only", async () => {
    fakeSearchServer({ mode: "text", results: [] });
    await renderInApp(<SearchPage q="beta" />, { paths: ROUTES });

    await screen.findByText("Matching titles, descriptions and transcripts");
    expect(screen.queryByRole("button", { name: /^How to match/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Where to look/ })).toBeInTheDocument();
  });

  test("looks where and how the reader chose, and keeps the query", async () => {
    const api = fakeSearchServer({ mode: "text", results: [] });
    const { user, router } = await renderInApp(<SearchPage q="beta" match="text" />, { paths: ROUTES });
    await screen.findByText("No matches for “beta”");
    expect(api.requestsTo("GET", "/api/v1/search")[0]?.query.get("match")).toBe("text");

    await user.click(screen.getByRole("button", { name: "Where to look: Everywhere" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Chapters" }));

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: "beta", in: "chapters", match: "text" });
    });
  });

  test("shows the video's poster, length and upload date next to its result", async () => {
    fakeSearchServer({ mode: "text", results: [hit({ snippet: "hello", startSeconds: 5 })] });
    await renderInApp(<SearchPage q="hello" />, { paths: ROUTES });
    const row = within(await screen.findByRole("list", { name: "Matches" }));

    await waitFor(() => {
      expect(document.querySelector("img")).toHaveAttribute("src", "https://cdn.example.test/weekly.jpg");
    });
    expect(row.getByText("10:00")).toBeVisible();
    expect(row.getByText("Dec 1, 2026")).toBeVisible();
  });

  test("asks for more results when the first page is full, up to what the API returns", async () => {
    const page = Array.from({ length: 20 }, (_item, index) =>
      hit({ videoId: `vid_${String(index)}`, title: `Lesson ${String(index + 1)}`, startSeconds: index }),
    );
    const api = fakeSearchServer({ mode: "text", results: page });
    const { user } = await renderInApp(<SearchPage q="lesson" />, { paths: ROUTES });

    await user.click(await screen.findByRole("button", { name: "Show more results" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", "/api/v1/search").map((request) => request.query.get("limit"))).toEqual([
        "20",
        "50",
      ]);
    });
    // Only those 20 matched, so there is nothing more to ask for.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Show more results" })).toBeNull();
    });
  });

  test("offers no more results when the first page is not full", async () => {
    fakeSearchServer({ mode: "text", results: [hit({ title: "Beta announcement" })] });
    await renderInApp(<SearchPage q="beta" />, { paths: ROUTES });

    await screen.findByRole("link", { name: /Beta announcement/ });
    expect(screen.queryByRole("button", { name: "Show more results" })).toBeNull();
  });

  test("says when nothing matches", async () => {
    fakeSearchServer({ mode: "text", results: [] });
    await renderInApp(<SearchPage q="zebra" />, { paths: ROUTES });

    expect(await screen.findByText("No matches for “zebra”")).toBeVisible();
  });

  test("says why a search failed and searches again on retry", async () => {
    const api = installFakeApi().on("GET", "/api/v1/search", failure(500, "The search index is unavailable"));
    const { user } = await renderInApp(<SearchPage q="beta" />, { paths: ROUTES });

    expect(await screen.findByText("The search did not work")).toBeVisible();
    expect(screen.getByText("The server did not answer. Try again in a moment.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", "/api/v1/search")).toHaveLength(2);
    });
  });

  test("invites a search and asks the API for nothing while the box is empty", async () => {
    const api = fakeSearchServer({ mode: "text", results: [] });
    await renderInApp(<SearchPage q={undefined} />, { paths: ROUTES });

    expect(await screen.findByText("Search across your library")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });

  test("puts the trimmed query in the address when searching", async () => {
    fakeSearchServer({ mode: "text", results: [] });
    const { user, router } = await renderInApp(<SearchPage q={undefined} />, { url: "/search", paths: ROUTES });

    await user.type(screen.getByRole("textbox", { name: "Search your videos" }), "  launch plan ");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ q: "launch plan" });
    });
  });

  test("asks for something to search for instead of searching for nothing", async () => {
    const api = fakeSearchServer({ mode: "text", results: [] });
    const { user } = await renderInApp(<SearchPage q={undefined} />, { url: "/search", paths: ROUTES });

    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("Enter something to search for")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
