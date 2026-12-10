// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { DirectUpload } from "#app/features/developers/api/upload-queries";
import { DirectUploadsPage } from "#app/features/developers/components/direct-uploads-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const IN_AN_HOUR = new Date(Date.now() + 60 * 60 * 1000);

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

describe("Direct uploads page (CFGO-14)", () => {
  test("lists uploads and cancels a waiting one", async () => {
    let uploads = [upload(), upload({ id: "upl_done", videoId: "vid_ready", status: "completed" })];
    const api = installFakeApi()
      .on("GET", "/api/v1/uploads", () => reply({ page: 1, limit: 20, total: uploads.length, uploads }))
      .on("POST", "/api/v1/uploads/:id/cancel", (_request, { id }) => {
        uploads = uploads.map((item) => (item.id === id ? { ...item, status: "cancelled" as const } : item));
        return reply(uploads.find((item) => item.id === id));
      });
    const { user } = await renderInApp(<DirectUploadsPage />, { paths: ["/videos/$videoId"] });

    const waiting = within(await screen.findByRole("row", { name: /upl_waiting/ }));
    expect(waiting.getByText("Waiting")).toBeVisible();
    expect(waiting.getByRole("link", { name: "vid_draft" })).toHaveAttribute("href", "/videos/vid_draft");
    const done = within(screen.getByRole("row", { name: /upl_done/ }));
    expect(done.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();

    await user.click(waiting.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/uploads/:id/cancel")).toHaveLength(1);
    });
    expect(await within(screen.getByRole("row", { name: /upl_waiting/ })).findByText("Cancelled")).toBeVisible();
  });

  test("filters by status", async () => {
    const api = installFakeApi().on("GET", "/api/v1/uploads", () =>
      reply({ page: 1, limit: 20, total: 0, uploads: [] }),
    );
    const { user } = await renderInApp(<DirectUploadsPage />, { paths: ["/videos/$videoId"] });

    expect(await screen.findByText("No direct uploads yet")).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "timed_out");

    expect(await screen.findByText("No timed out uploads")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/uploads").at(-1)?.query.get("status")).toBe("timed_out");
  });
});
