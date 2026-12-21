// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { TrashPage } from "#app/features/library/components/trash-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const LIST = "/api/v1/videos";

/** A fake API whose trash shrinks as the page restores or deletes videos; the organization keeps `retentionDays`. */
function fakeTrashServer(titles: string[], retentionDays: number | null = null) {
  const trashed = titles.map((title, index) =>
    videoDetail({
      id: `vid_${String(index + 1)}`,
      title,
      deletedAt: new Date(Date.now() - (index + 1) * 86_400_000),
    }),
  );
  const drop = (id: string | undefined) => {
    const index = trashed.findIndex((video) => video.id === id);
    if (index !== -1) trashed.splice(index, 1);
  };
  const api = installFakeApi()
    .on(
      "GET",
      "/api/v1/organization/settings",
      reply({ trashRetentionDays: retentionDays, instanceDefaults: { trashRetentionDays: 30 } }),
    )
    .on("GET", LIST, ({ query }) => {
      const page = Number(query.get("page") ?? "1");
      const limit = Number(query.get("limit") ?? "20");
      const videos = trashed.slice((page - 1) * limit, page * limit);
      return reply({ page, limit, total: trashed.length, storedBytes: 2_254_857_830, nextCursor: null, videos });
    })
    .on("POST", `${LIST}/:id/restore`, (_request, { id }) => {
      drop(id);
      return reply({ status: "restored", videoId: id });
    })
    .on("DELETE", `${LIST}/:id/permanent`, (_request, { id }) => {
      drop(id);
      return reply({ status: "deleted_permanently", videoId: id });
    });
  return api;
}

describe("Trash page", () => {
  test("says when the trash is empty", async () => {
    fakeTrashServer([]);
    await renderInApp(<TrashPage />);

    expect(await screen.findByText("The trash is empty")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Empty trash" })).not.toBeInTheDocument();
  });

  test("lists trashed videos with the day each is deleted for good", async () => {
    fakeTrashServer(["Board meeting", "Product demo"]);
    await renderInApp(<TrashPage />);

    const row = within(await screen.findByRole("row", { name: /Board meeting/ }));
    expect(row.getByText("in 29 days")).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Product demo/ })).getByText("in 28 days")).toBeVisible();
    expect(screen.getByText("2 videos · 2.1 GB of stored files")).toBeVisible();
  });

  test("counts down from the organization's own retention", async () => {
    fakeTrashServer(["Board meeting"], 7);
    await renderInApp(<TrashPage />);

    expect(await screen.findByText("in 6 days")).toBeVisible();
    expect(
      screen.getByText(/deleted for good 7 days after they were trashed|deleted for good after 7 days/),
    ).toBeVisible();
  });

  test("restores one video from its row", async () => {
    const api = fakeTrashServer(["Board meeting", "Product demo"]);
    const { user } = await renderInApp(<TrashPage />);

    const row = within(await screen.findByRole("row", { name: /Board meeting/ }));
    await user.click(row.getByRole("button", { name: "Actions for Board meeting" }));
    await user.click(await screen.findByRole("menuitem", { name: "Restore" }));

    await waitFor(() => {
      expect(screen.queryByRole("row", { name: /Board meeting/ })).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${LIST}/:id/restore`).map((request) => request.path)).toEqual([
      `${LIST}/vid_1/restore`,
    ]);
  });

  test("deletes the selected videos for good after asking", async () => {
    const api = fakeTrashServer(["Board meeting", "Product demo", "Onboarding"]);
    const { user } = await renderInApp(<TrashPage />);

    await user.click(await screen.findByRole("checkbox", { name: "Select Board meeting" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Onboarding" }));
    const bar = within(screen.getByRole("toolbar", { name: "Selected videos" }));
    expect(bar.getByText("2 selected")).toBeVisible();
    await user.click(bar.getByRole("button", { name: "Delete permanently" }));

    const confirm = await screen.findByRole("alertdialog", { name: "Delete 2 videos permanently?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${LIST}/:id/permanent`)).toHaveLength(2);
    });
    expect(await screen.findByRole("row", { name: /Product demo/ })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("row", { name: /Onboarding/ })).not.toBeInTheDocument();
    });
  });

  test("empties the whole trash, not only the page on screen", async () => {
    const titles = Array.from({ length: 23 }, (_, index) => `Clip ${String(index + 1)}`);
    const api = fakeTrashServer(titles);
    const { user } = await renderInApp(<TrashPage />);

    expect(await screen.findByText("Showing 1–20 of 23")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Empty trash" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Empty the trash?" });
    expect(within(confirm).getByText(/All 23 videos in the trash/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Empty trash" }));

    expect(await screen.findByText("The trash is empty")).toBeVisible();
    expect(api.requestsTo("DELETE", `${LIST}/:id/permanent`)).toHaveLength(23);
  });

  test("restores everything", async () => {
    const api = fakeTrashServer(["Board meeting", "Product demo"]);
    const { user } = await renderInApp(<TrashPage />);

    await user.click(await screen.findByRole("button", { name: "Restore all" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Restore everything?" });
    await user.click(within(confirm).getByRole("button", { name: "Restore all" }));

    expect(await screen.findByText("The trash is empty")).toBeVisible();
    expect(api.requestsTo("POST", `${LIST}/:id/restore`)).toHaveLength(2);
  });

  test("shows members the trash read-only: only owners and admins restore or delete", async () => {
    fakeTrashServer(["Board meeting"]);
    await renderInApp(<TrashPage />, { role: "member" });

    const row = within(await screen.findByRole("row", { name: /Board meeting/ }));
    expect(row.queryByRole("button", { name: "Actions for Board meeting" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Empty trash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore all" })).not.toBeInTheDocument();
  });
});
