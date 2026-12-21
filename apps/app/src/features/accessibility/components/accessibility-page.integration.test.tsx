// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AccessibilityPage } from "#app/features/accessibility/components/accessibility-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const REPORT = {
  total: 4,
  complete: 1,
  captions: { none: 2, auto: 1, reviewed: 1 },
  transcript: 2,
  audioDescriptionStated: 1,
};

const VIDEO = {
  id: "vid_town",
  title: "Town hall",
  captions: "none",
  transcript: false,
  audioDescription: null,
  complete: false,
  thumbnailUrl: null,
  languages: 0,
};

// MKT-11: the organization's accessibility report.
describe("Accessibility page", () => {
  test("shows how many ready videos are accessible and the ones to fix", async () => {
    const api = installFakeApi()
      .on("GET", "/api/v1/accessibility/report", reply(REPORT))
      .on("GET", "/api/v1/accessibility/videos", reply({ total: 1, pageSize: 25, videos: [VIDEO] }))
      .on("POST", "/api/v1/videos/:id/ai/rerun", reply({ status: "queued" }));
    const { user } = await renderInApp(<AccessibilityPage />, { paths: ["/videos", "/videos/$videoId"] });

    expect(await screen.findByText("25%")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the videos that are not yet accessible/ })).toHaveAttribute(
      "href",
      "/videos?access=incomplete",
    );
    expect(screen.getByRole("link", { name: /No captions/ })).toHaveAttribute("href", "/videos?access=no-captions");
    expect(await screen.findByRole("link", { name: "Town hall" })).toHaveAttribute("href", "/videos/vid_town");

    await user.click(screen.getByRole("radio", { name: "No captions · 2" }));
    await waitFor(() => {
      expect(api.requestsTo("GET", "/api/v1/accessibility/videos").at(-1)?.query.get("filter")).toBe("no-captions");
    });
    await user.click(screen.getByRole("button", { name: "Generate captions" }));
    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos/:id/ai/rerun")).toHaveLength(1);
    });
  });
});
