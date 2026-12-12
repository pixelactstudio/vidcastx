// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const REPORTS = "/api/v1/playback/pb_public/reports";

// MKT-36: a viewer reports a video from its public page.
describe("ReportVideoDialog", () => {
  test("sends the reason and details, leaving out an empty email, and thanks the viewer", async () => {
    const api = installFakeApi().on("POST", REPORTS, reply({ received: true }));
    const { user } = await renderInApp(<ReportVideoDialog playbackId="pb_public" token={undefined} />);

    await user.click(screen.getByRole("button", { name: "Report" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.selectOptions(dialog.getByLabelText("Reason"), "copyright");
    await user.type(dialog.getByLabelText("What is wrong? (optional)"), "This is my film");
    await user.click(dialog.getByRole("button", { name: "Send report" }));

    expect(await dialog.findByText(/Thank you/)).toBeInTheDocument();
    expect(api.requestsTo("POST", REPORTS).map((request) => request.body)).toEqual([
      { reason: "copyright", details: "This is my film" },
    ]);
  });

  test("checks the email before sending", async () => {
    const api = installFakeApi().on("POST", REPORTS, reply({ received: true }));
    const { user } = await renderInApp(<ReportVideoDialog playbackId="pb_public" token={undefined} />);

    await user.click(screen.getByRole("button", { name: "Report" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Your email (optional)"), "not-an-email");
    await user.click(dialog.getByRole("button", { name: "Send report" }));

    expect(await dialog.findByText("Enter a valid email address")).toBeInTheDocument();
    await waitFor(() => {
      expect(api.requestsTo("POST", REPORTS)).toHaveLength(0);
    });
  });
});
