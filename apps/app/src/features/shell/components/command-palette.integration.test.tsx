// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { CommandPalette } from "#app/features/shell/components/command-palette";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const ROUTES = ["/videos/$videoId", "/search", "/developers/api-keys", "/developers/webhooks"];

async function renderPalette() {
  const actions = { upload: vi.fn(), newFolder: vi.fn(), newLiveStream: vi.fn(), openCommandPalette: vi.fn() };
  const onOpenChange = vi.fn();
  const rendered = await renderInApp(<CommandPalette open onOpenChange={onOpenChange} actions={actions} />, {
    paths: ROUTES,
  });
  return { ...rendered, actions, onOpenChange };
}

describe("CommandPalette", () => {
  test("offers to search the videos for whatever is typed, even when no page matches", async () => {
    const { user, router } = await renderPalette();

    await user.type(screen.getByRole("combobox"), "town hall");

    expect(await screen.findByRole("option", { name: "Search videos for “town hall”" })).toBeVisible();
    expect(screen.queryByText("Nothing matches.")).not.toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(router.state.location.pathname).toBe("/search");
    expect(router.state.location.search).toEqual({ q: "town hall" });
  });

  test("lists matching pages first and the video search last", async () => {
    const { user, router } = await renderPalette();

    await user.type(screen.getByRole("combobox"), "api");

    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveTextContent("API keys");
    expect(options.at(-1)).toHaveTextContent("Search videos for “api”");

    await user.keyboard("{Enter}");
    expect(router.state.location.pathname).toBe("/developers/api-keys");
  });

  test("matches every word typed, in any order", async () => {
    const { user } = await renderPalette();

    await user.type(screen.getByRole("combobox"), "hooks dev");

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Webhooks", "Search videos for “hooks dev”"]);
  });

  test("finds videos by name and by what is said in them", async () => {
    const found = (overrides: Record<string, unknown>) => ({
      videoId: "vid_demo",
      title: "Sales demo",
      playbackId: "pb_demo",
      startSeconds: 0,
      endSeconds: null,
      snippet: null,
      chapter: null,
      score: null,
      ...overrides,
    });
    installFakeApi()
      .on(
        "GET",
        "/api/v1/search",
        reply({
          mode: "hybrid",
          nextCursor: null,
          results: [
            found({}),
            found({ videoId: "vid_pod", title: "Podcast", startSeconds: 83.4, snippet: "the price stays flat" }),
          ],
        }),
      )
      .on("GET", "/api/v1/videos/:id", (_request, { id }) => reply(videoDetail({ id })));
    const { user, router } = await renderPalette();

    await user.type(screen.getByRole("combobox"), "price");
    expect(await screen.findByRole("option", { name: /Sales demo/ })).toBeVisible();
    await user.click(await screen.findByRole("option", { name: /the price stays flat/ }));

    expect(router.state.location.pathname).toBe("/videos/vid_pod");
    expect(router.state.location.search).toEqual({ t: 83 });
  });

  test("starts something new", async () => {
    const { user, actions, onOpenChange } = await renderPalette();

    await user.type(screen.getByRole("combobox"), "import");
    await user.keyboard("{Enter}");

    expect(actions.upload).toHaveBeenCalledWith("url");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
