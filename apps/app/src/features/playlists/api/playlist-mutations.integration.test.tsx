// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { useMovePlaylistVideo } from "#app/features/playlists/api/playlist-mutations";
import { playlistQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

function MoveToTop() {
  const move = useMovePlaylistVideo("pl_1");
  return (
    <button
      type="button"
      onClick={() => {
        move.mutate({ videoId: "vid_2", position: 0 });
      }}
    >
      Move to top
    </button>
  );
}

describe("useMovePlaylistVideo", () => {
  test("moves one video and keeps the playlist the API returned", async () => {
    const moved = { id: "pl_1", videos: [{ id: "vid_2" }, { id: "vid_1" }] };
    const api = installFakeApi().on("PATCH", "/api/v1/playlists/:id/videos/:videoId", reply(moved));
    const { user, queryClient } = await renderInApp(<MoveToTop />);

    await user.click(screen.getByRole("button", { name: "Move to top" }));

    await waitFor(() => {
      expect(queryClient.getQueryData(playlistQueryOptions(TEST_ORG.id, "pl_1").queryKey)).toEqual(moved);
    });
    expect(api.requests[0]).toMatchObject({ path: "/api/v1/playlists/pl_1/videos/vid_2", body: { position: 0 } });
  });
});
