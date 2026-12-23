// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ReviewTab } from "#app/features/videos/components/review-tab";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const REVIEW = "/api/v1/videos/vid_review/review";

const HISTORY = {
  status: "pending",
  events: [
    {
      id: "rev_1",
      action: "requested",
      comment: "Ready for a look",
      actorId: "usr_member",
      actorName: "Sam",
      createdAt: "2026-12-01T10:00:00.000Z",
    },
  ],
};

const tab = (status: "pending" | null, canDecide: boolean) => (
  <ReviewTab videoId="vid_review" status={status} userName="Ada Admin" canDecide={canDecide} />
);

describe("Review tab", () => {
  test("shows the history and lets a manager send the video back with a comment", async () => {
    const api = installFakeApi()
      .on("GET", REVIEW, reply(HISTORY))
      .on("POST", REVIEW, reply({ ...HISTORY, status: "changes_requested" }));
    const { user } = await renderInApp(tab("pending", true));

    expect(await screen.findByText("Ready for a look")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask for review" })).not.toBeInTheDocument();
    const requestChanges = screen.getByRole("button", { name: "Request changes" });
    await user.click(requestChanges);
    expect(screen.getByText("Say what needs to change in a comment")).toBeVisible();
    expect(api.requestsTo("POST", REVIEW)).toHaveLength(0);

    await user.type(screen.getByLabelText("Review comment"), "Trim the intro");
    await user.click(requestChanges);

    await waitFor(() => {
      expect(api.requestsTo("POST", REVIEW).map((request) => request.body)).toEqual([
        { action: "request_changes", comment: "Trim the intro" },
      ]);
    });
  });

  test("lets a member ask for review but not decide", async () => {
    const api = installFakeApi()
      .on("GET", REVIEW, reply({ status: null, events: [] }))
      .on("POST", REVIEW, reply(HISTORY));
    const { user } = await renderInApp(tab(null, false), { role: "member" });

    expect(await screen.findByText("No review yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask for review" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", REVIEW).map((request) => request.body)).toEqual([{ action: "request" }]);
    });
  });

  test("gives a viewer the history only", async () => {
    installFakeApi().on("GET", REVIEW, reply(HISTORY));
    await renderInApp(tab("pending", false), { role: "viewer" });

    expect(await screen.findByText("Ready for a look")).toBeInTheDocument();
    expect(screen.queryByLabelText("Review comment")).not.toBeInTheDocument();
  });
});
