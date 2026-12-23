// @vitest-environment jsdom
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { DirectUpload, DirectUploadStatus } from "#app/features/developers/api/upload-queries";
import { DirectUploadsPage } from "#app/features/developers/components/direct-uploads-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const IN_AN_HOUR = new Date(Date.now() + 60 * 60 * 1000);
const PATHS = ["/videos/$videoId"];

function upload(overrides: Partial<DirectUpload> = {}): DirectUpload {
  return {
    id: "upl_waiting",
    videoId: "vid_draft",
    status: "waiting",
    corsOrigin: "https://app.example.com",
    timeoutSeconds: 3600,
    expiresAt: IN_AN_HOUR,
    createdAt: new Date("2026-12-10T10:00:00Z"),
    updatedAt: new Date("2026-12-10T10:00:00Z"),
    ...overrides,
  };
}

/** The page with its filter and page number held as the route holds them in the address. */
function Page({ page = 1 }: { page?: number }) {
  const [view, setView] = useState<{ page: number; status: DirectUploadStatus | undefined }>({
    page,
    status: undefined,
  });
  return <DirectUploadsPage {...view} onChange={setView} />;
}

async function table() {
  return within(await screen.findByRole("table", { name: "Uploads" }));
}

describe("Direct uploads page (CFGO-14)", () => {
  test("lists uploads and cancels a waiting one after asking", async () => {
    let uploads = [upload(), upload({ id: "upl_done", videoId: "vid_ready", status: "completed" })];
    const api = installFakeApi()
      .on("GET", "/api/v1/uploads", () => reply({ page: 1, limit: 20, total: uploads.length, uploads }))
      .on("POST", "/api/v1/uploads/:id/cancel", (_request, { id }) => {
        uploads = uploads.map((item) => (item.id === id ? { ...item, status: "cancelled" as const } : item));
        return reply(uploads.find((item) => item.id === id));
      });
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    const rows = await table();
    const waiting = within(rows.getByRole("row", { name: /upl_waiting/ }));
    expect(waiting.getByText("Waiting")).toBeVisible();
    expect(waiting.getByRole("link", { name: "vid_draft" })).toHaveAttribute("href", "/videos/vid_draft");
    const done = within(rows.getByRole("row", { name: /upl_done/ }));
    expect(done.queryByRole("button")).not.toBeInTheDocument();

    await user.click(waiting.getByRole("button", { name: "Cancel upl_waiting" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Cancel this upload?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel upload" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/uploads/upl_waiting/cancel")).toHaveLength(1);
    });
    await waitFor(() => {
      expect(within(rows.getByRole("row", { name: /upl_waiting/ })).getByText("Cancelled")).toBeVisible();
    });
  });

  test("filters by status and says what an empty filter means", async () => {
    const api = installFakeApi().on("GET", "/api/v1/uploads", ({ query }) => {
      const uploads = query.has("status") ? [] : [upload()];
      return reply({ page: 1, limit: 20, total: uploads.length, uploads });
    });
    const { user } = await renderInApp(<Page />, { paths: PATHS });
    await table();

    await user.click(screen.getByRole("button", { name: "Status: All statuses" }));
    await user.click(await screen.findByRole("menuitemradio", { name: /^Timed out/ }));
    await user.keyboard("{Escape}");

    expect(await screen.findByText("No timed out uploads")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/uploads").at(-1)?.query.get("status")).toBe("timed_out");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect((await table()).getByRole("row", { name: /upl_waiting/ })).toBeVisible();
  });

  test("pages through more uploads than fit on one", async () => {
    const api = installFakeApi().on("GET", "/api/v1/uploads", () =>
      reply({ page: 1, limit: 20, total: 1284, uploads: [upload()] }),
    );
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText("1–20 of 1,284 uploads")).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("21–40 of 1,284 uploads")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/uploads").at(-1)?.query.get("page")).toBe("2");
  });

  test("goes to the last page there is when the address asks for a later one", async () => {
    const all = Array.from({ length: 21 }, (_, index) => upload({ id: `upl_${String(index + 1)}` }));
    installFakeApi().on("GET", "/api/v1/uploads", ({ query }) => {
      const page = Number(query.get("page"));
      return reply({ page, limit: 20, total: all.length, uploads: all.slice((page - 1) * 20, page * 20) });
    });
    await renderInApp(<Page page={9} />, { paths: PATHS });

    expect((await table()).getByRole("row", { name: /upl_21/ })).toBeVisible();
    expect(screen.getByText("21–21 of 21 uploads")).toBeVisible();
    expect(screen.queryByText("No direct uploads yet")).not.toBeInTheDocument();
  });

  test("invites nothing but waiting when there are none", async () => {
    installFakeApi().on("GET", "/api/v1/uploads", () => reply({ page: 1, limit: 20, total: 0, uploads: [] }));
    await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText("No direct uploads yet")).toBeVisible();
  });

  test("shows a viewer the list without a way to cancel", async () => {
    installFakeApi().on("GET", "/api/v1/uploads", () => reply({ page: 1, limit: 20, total: 1, uploads: [upload()] }));
    await renderInApp(<Page />, { paths: PATHS, role: "viewer" });

    const rows = await table();
    expect(rows.getByRole("row", { name: /upl_waiting/ })).toBeVisible();
    expect(rows.queryByRole("button")).not.toBeInTheDocument();
  });

  test("tells someone limited to some folders why there is nothing", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/uploads",
      reply({ error: "Needs the whole library", code: "full_library_required" }, 403),
    );
    await renderInApp(<Page />, { paths: PATHS, folderLimited: true });

    expect(await screen.findByText("You can only open some folders")).toBeVisible();
  });
});
