// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ReviewCard } from "#app/features/videos/components/review-card";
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

describe("Review card", () => {
  test("shows the history and lets a manager send the video back with a comment", async () => {
    const api = installFakeApi()
      .on("GET", REVIEW, reply(HISTORY))
      .on("POST", REVIEW, reply({ ...HISTORY, status: "changes_requested" }));
    const { user } = await renderInApp(
      <ReviewCard orgId="org_1" videoId="vid_review" status="pending" canDecide canRequest />,
    );

    expect(await screen.findByText("Ready for a look")).toBeInTheDocument();
    expect(screen.getByText("Waiting for review")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask for review" })).not.toBeInTheDocument();
    const requestChanges = screen.getByRole("button", { name: "Request changes" });
    expect(requestChanges).toBeDisabled();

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
    const { user } = await renderInApp(
      <ReviewCard orgId="org_1" videoId="vid_review" status={null} canDecide={false} canRequest />,
      { role: "member" },
    );

    expect(await screen.findByText("No review yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask for review" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", REVIEW).map((request) => request.body)).toEqual([{ action: "request" }]);
    });
  });
});
