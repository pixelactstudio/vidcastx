// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AccessibilityPage } from "#app/features/accessibility/components/accessibility-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

// MKT-11: the organization's accessibility report.
describe("Accessibility page", () => {
  test("shows how many ready videos are accessible and links to the rest", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/accessibility/report",
      reply({
        total: 4,
        complete: 1,
        captions: { none: 2, auto: 1, reviewed: 1 },
        transcript: 2,
        audioDescriptionStated: 1,
      }),
    );
    await renderInApp(<AccessibilityPage />, { paths: ["/videos"] });

    expect(await screen.findByText("1 of 4 ready videos are accessible")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the videos that are not yet accessible/ })).toHaveAttribute(
      "href",
      "/videos?access=incomplete",
    );
    expect(screen.getByRole("link", { name: /No captions/ })).toHaveAttribute("href", "/videos?access=no-captions");
  });
});
