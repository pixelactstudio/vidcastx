// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AccessibilityPage } from "#app/features/accessibility/components/accessibility-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const REPORT = {
  total: 4,
  complete: 1,
  captions: { none: 2, auto: 1, reviewed: 1 },
  transcript: 2,
  audioDescriptionStated: 3,
};

const VIDEO = {
  id: "vid_town",
  title: "Town hall",
  captions: "none",
  transcript: false,
  audioDescription: null,
  complete: false,
  thumbnailUrl: null,
  views: 12,
  languages: 0,
};

const PATHS = ["/videos", "/videos/$videoId"];

// MKT-11: the organization's accessibility report.
describe("Accessibility page", () => {
  test("says what is missing and lists the most viewed videos to fix", async () => {
    const api = installFakeApi()
      .on("GET", "/api/v1/accessibility/report", reply(REPORT))
      .on("GET", "/api/v1/accessibility/videos", reply({ total: 3, pageSize: 7, videos: [VIDEO] }))
      .on("POST", "/api/v1/videos/:id/ai/rerun", reply({ status: "queued" }));
    const { user } = await renderInApp(<AccessibilityPage />, { paths: PATHS });

    expect(await screen.findByRole("heading", { name: "1 of 4 ready videos are accessible" })).toBeInTheDocument();
    expect(screen.getByText("2 videos have no captions")).toBeInTheDocument();
    expect(screen.getByText("1 video does not say if an audio description is there")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review captions" })).toHaveAttribute(
      "href",
      "/videos?access=unreviewed-captions&status=ready",
    );
    expect(screen.getByRole("link", { name: "See videos" })).toHaveAttribute(
      "href",
      "/videos?access=no-audio-description&status=ready",
    );

    const table = await screen.findByRole("table", { name: "Not yet accessible" });
    expect(within(table).getByRole("link", { name: "Town hall" })).toHaveAttribute("href", "/videos/vid_town");
    expect(api.requestsTo("GET", "/api/v1/accessibility/videos").at(-1)?.query.get("sort")).toBe("views");

    await user.click(within(table).getByRole("button", { name: "Actions for Town hall" }));
    await user.click(await screen.findByRole("menuitem", { name: "Generate captions" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/ai/rerun")).toHaveLength(1);
    });
  });

  test("offers a viewer only to see the videos", async () => {
    installFakeApi()
      .on("GET", "/api/v1/accessibility/report", reply(REPORT))
      .on("GET", "/api/v1/accessibility/videos", reply({ total: 3, pageSize: 7, videos: [VIDEO] }));
    await renderInApp(<AccessibilityPage />, { paths: PATHS, role: "viewer" });

    expect(await screen.findAllByRole("link", { name: "See videos" })).toHaveLength(3);
    expect(screen.queryByRole("link", { name: "Add captions" })).not.toBeInTheDocument();
  });

  test("says when nothing is missing", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/accessibility/report",
      reply({ ...REPORT, complete: 4, captions: { none: 0, auto: 0, reviewed: 4 }, audioDescriptionStated: 4 }),
    );
    await renderInApp(<AccessibilityPage />, { paths: PATHS });

    expect(await screen.findByText("Nothing is missing")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "What is missing" })).not.toBeInTheDocument();
  });
});
