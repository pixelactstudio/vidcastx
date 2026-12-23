// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { FolderSummary } from "#app/features/library/types";
import type { FakeApi, FakeReply } from "#app/test/fake-api";
import { LibraryPage } from "#app/features/library/components/library-page";
import { useUpdateVideo } from "#app/features/videos/api/video-mutations";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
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

    await user.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Third clip")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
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

function failed(id: string, title: string, failureCode: "no_video_stream" | "timed_out") {
  return videoDetail({ id, title, status: "failed", failureCode, failureReason: "It did not work" });
}

/** A root folder with one of each failure: theirs to replace, and ours to try again. */
function fakeFailures() {
  return installFakeApi()
    .on(
      "GET",
      BROWSE,
      reply({
        folder: null,
        ancestors: [],
        folders: [],
        pinnedFolders: [],
        pinnedVideos: [],
        videos: [failed("vid_a", "Silent reel", "no_video_stream"), failed("vid_b", "Full disk", "timed_out")],
        nextCursor: null,
        videoCount: 2,
      }),
    )
    .on("POST", "/api/v1/videos/:id/retry", reply({ status: "queued", videoId: "vid_b" }));
}

function subfolder(name: string): FolderSummary {
  return {
    id: `fld_${name}`,
    name,
    color: "#64748b",
    coverImageUrl: null,
    visibility: "private",
    pinned: false,
    parentId: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    videoCount: 0,
    totalVideoCount: 0,
    subfolderCount: 0,
  };
}

/** A root folder with these folders and videos; the API filters the videos only. */
function fakeRoot(folders: string[], titles: string[]) {
  return installFakeApi().on("GET", BROWSE, ({ query }) => {
    const videos = titles.filter((title) => title.toLowerCase().includes(query.get("q") ?? ""));
    return reply({
      folder: null,
      ancestors: [],
      folders: folders.map((name) => subfolder(name)),
      pinnedFolders: [],
      pinnedVideos: [],
      videos: videos.map((title) => videoDetail({ id: `vid_${title}`, title })),
      nextCursor: null,
      videoCount: videos.length,
    });
  });
}

describe("Library page, filtering by name", () => {
  test("keeps the focus in the field in a folder that has only folders", async () => {
    const api = fakeRoot(["Marketing", "Sales"], []);
    const { user } = await renderLibrary();
    const field = await screen.findByRole("searchbox", { name: "Filter by name" });

    await user.click(field);
    await user.keyboard("mark");

    expect(field).toHaveFocus();
    expect(field).toHaveValue("mark");
    expect(screen.getByText("Marketing")).toBeVisible();
    expect(screen.queryByText("Sales")).not.toBeInTheDocument();

    await user.keyboard("zz");
    await waitFor(() => {
      expect(api.requestsTo("GET", BROWSE).some((request) => request.query.get("q") === "markzz")).toBe(true);
    });
    expect(await screen.findByText("Nothing here matches “markzz”")).toBeVisible();
    expect(field).toHaveFocus();
  });

  test("does not call a folder empty while the answer to a cleared filter is on its way", async () => {
    fakeRoot([], ["Keynote"]);
    const { user } = await renderLibrary();
    const field = await screen.findByRole("searchbox", { name: "Filter by name" });
    await user.type(field, "zzz");
    await waitFor(() => {
      expect(screen.queryByText("Keynote")).not.toBeInTheDocument();
    });

    await user.clear(field);

    expect(screen.queryByText("Your library is empty")).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(await screen.findByText("Keynote")).toBeVisible();
  });
});

/** Holds the answer to every change of a video until `answer` is called. */
function holdChanges(api: FakeApi) {
  let answer: (answer: FakeReply) => void = () => undefined;
  const held = new Promise<FakeReply>((resolve) => {
    answer = resolve;
  });
  api.on("PATCH", "/api/v1/videos/:id", async () => held);
  return answer;
}

describe("Library page, changing a video of the loaded list", () => {
  test("pins a video on the second page: asks the API, and shows the pin before it answers", async () => {
    const api = fakeLibrary();
    holdChanges(api);
    const { user } = await renderLibrary();
    await user.click(await screen.findByRole("button", { name: "Load more" }));
    await user.click(await screen.findByRole("button", { name: "Actions for Third clip" }));
    await user.click(await screen.findByRole("menuitem", { name: "Pin to the top" }));

    expect(await screen.findByLabelText("Pinned")).toBeInTheDocument();
    expect(screen.getByText("First clip")).toBeInTheDocument();
    expect(api.requestsTo("PATCH", "/api/v1/videos/:id")).toMatchObject([
      { path: "/api/v1/videos/vid_Thirdclip0", body: { pinned: true } },
    ]);
  });

  test("takes the pin back when the API refuses it", async () => {
    const api = fakeLibrary();
    const answer = holdChanges(api);
    const { user } = await renderLibrary();
    await user.click(await screen.findByRole("button", { name: "Actions for First clip" }));
    await user.click(await screen.findByRole("menuitem", { name: "Pin to the top" }));
    expect(await screen.findByLabelText("Pinned")).toBeInTheDocument();

    answer(failure(403, "You cannot change this video"));

    await waitFor(() => {
      expect(screen.queryByLabelText("Pinned")).not.toBeInTheDocument();
    });
    expect(screen.getByText("First clip")).toBeInTheDocument();
  });

  test("saves a video's details while the library is still in the cache", async () => {
    const api = fakeLibrary().on("PATCH", "/api/v1/videos/:id", reply({ status: "updated" }));
    const { user } = await renderInApp(
      <>
        <LibraryPage folderId={null} view="grid" onViewChange={vi.fn()} sort="newest" onSortChange={vi.fn()} />
        <SaveTitle />
      </>,
      { paths: ROUTES },
    );
    await screen.findByText("First clip");

    await user.click(screen.getByRole("button", { name: "Save title" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/:id").map((request) => request.body)).toEqual([
        { title: "Keynote", visibility: "public" },
      ]);
    });
  });
});

/** Saves the way the video's page does. */
function SaveTitle() {
  const update = useUpdateVideo("vid_Firstclip0");
  return (
    <button
      type="button"
      onClick={() => {
        update.mutate({ title: "Keynote", visibility: "public" });
      }}
    >
      Save title
    </button>
  );
}

describe("Library page, by what the viewer may do", () => {
  test("offers another file for a broken one, and another try for a failure of the server", async () => {
    const api = fakeFailures();
    const { user } = await renderLibrary();
    await screen.findByText("Silent reel");

    expect(screen.getByRole("button", { name: "Replace file" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/retry").map((request) => request.path)).toEqual([
        "/api/v1/videos/vid_b/retry",
      ]);
    });
  });

  test("gives a viewer no way to add or change anything", async () => {
    fakeLibrary();
    await renderInApp(
      <LibraryPage folderId={null} view="grid" onViewChange={vi.fn()} sort="newest" onSortChange={vi.fn()} />,
      { paths: ROUTES, role: "viewer" },
    );
    await screen.findByText("First clip");

    expect(screen.queryByRole("button", { name: "Upload" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New folder" })).not.toBeInTheDocument();
    expect(screen.getByText("Every folder and video of Acme you may see.")).toBeVisible();
  });
});

/** Answers the media query for a phone, so the page lays itself out as on one. */
function screenIs(phone: boolean) {
  vi.mocked(globalThis.matchMedia).mockImplementation((query: string) => ({
    matches: phone && query === "(max-width: 767px)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    // oxlint-disable-next-line typescript/no-deprecated -- MediaQueryList still declares it, so the stub must have it
    addListener: vi.fn(),
    // oxlint-disable-next-line typescript/no-deprecated -- MediaQueryList still declares it, so the stub must have it
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
}

describe("Library page on a phone", () => {
  afterEach(() => {
    screenIs(false);
  });

  test("lists the videos as rows, where a held press selects and then a tap does", async () => {
    screenIs(true);
    fakeLibrary();
    await renderLibrary();
    const first = await screen.findByRole("link", { name: "First clip" });
    expect(screen.queryByRole("button", { name: "New folder" })).not.toBeInTheDocument();

    fireEvent.pointerDown(first);
    expect(await screen.findByText("1 selected", undefined, { timeout: 2000 })).toBeVisible();
    fireEvent.pointerUp(first);
    // The click that ends the hold neither opens the video nor undoes the choice.
    fireEvent.click(first);
    expect(screen.getByText("1 selected")).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Second clip" }));
    expect(screen.getByText("2 selected")).toBeVisible();
  });
});
