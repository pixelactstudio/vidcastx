// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { CallsToActionCard } from "#app/features/videos/components/calls-to-action-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

const SETTINGS = "/api/v1/videos/vid_1/viewer-settings";

const ENROLL = {
  id: "cta_enroll",
  placement: "end",
  text: "Get the full course",
  buttonLabel: "Enroll",
  url: "https://example.com/course",
  startSeconds: null,
  endSeconds: null,
};

const PatchSchema = z.object({ callsToAction: z.array(z.record(z.string(), z.unknown())) });

function settings(callsToAction: unknown[]) {
  return {
    access: "token",
    hasPassword: false,
    watchPageEnabled: null,
    embedEnabled: null,
    embedDomains: null,
    ipAllowList: null,
    ipDenyList: null,
    callsToAction,
    effective: { watchPage: true, embed: true, embedDomains: [], ipAllowList: [], ipDenyList: [] },
  };
}

function fakeServer(callsToAction: unknown[]) {
  return installFakeApi()
    .on("GET", SETTINGS, reply(settings(callsToAction)))
    .on("PATCH", SETTINGS, ({ body }) => {
      const sent = PatchSchema.parse(body).callsToAction;
      // The API gives a new call to action an ID and keeps the IDs sent back.
      return reply(settings(sent.map((cta, index) => ({ id: `cta_${String(index)}`, ...cta }))));
    });
}

describe("Calls to action card", () => {
  test("lists the video's calls to action", async () => {
    fakeServer([ENROLL]);
    await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    expect(await screen.findByText("End screen · example.com/course")).toBeVisible();
    expect(screen.getByText("End screen · example.com/course")).toBeVisible();
  });

  test("adds an overlay and keeps the ones already there (MKT-24)", async () => {
    const api = fakeServer([ENROLL]);
    const { user } = await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Add call to action" }));
    await user.type(screen.getByLabelText("Button label"), "Subscribe");
    await user.type(screen.getByLabelText("Link"), "https://example.com/subscribe");
    await user.type(screen.getByLabelText("Appears at"), "0:30");
    await user.type(screen.getByLabelText("Goes away at"), "1:00");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        {
          callsToAction: [
            ENROLL,
            {
              placement: "overlay",
              text: "",
              buttonLabel: "Subscribe",
              url: "https://example.com/subscribe",
              startSeconds: 30,
              endSeconds: 60,
            },
          ],
        },
      ]);
    });
  });

  test("changes one in place and keeps its ID", async () => {
    const api = fakeServer([ENROLL]);
    const { user } = await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Edit Enroll" }));
    const label = await screen.findByLabelText("Button label");
    await user.clear(label);
    await user.type(label, "Join");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([
        { callsToAction: [{ ...ENROLL, buttonLabel: "Join" }] },
      ]);
    });
  });

  test("refuses a link that is not http(s)", async () => {
    const api = fakeServer([]);
    const { user } = await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Add call to action" }));
    await user.type(screen.getByLabelText("Button label"), "Click");
    await user.type(screen.getByLabelText("Link"), "javascript:alert(1)");
    await user.type(screen.getByLabelText("Appears at"), "5");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("Use an http:// or https:// link")).toBeVisible();
    expect(api.requestsTo("PATCH", SETTINGS)).toHaveLength(0);
  });

  test("removes one and sends the rest", async () => {
    const overlay = { ...ENROLL, id: "cta_overlay", placement: "overlay", buttonLabel: "Buy", startSeconds: 5 };
    const api = fakeServer([ENROLL, overlay]);
    const { user } = await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Remove Enroll" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", SETTINGS).map((request) => request.body)).toEqual([{ callsToAction: [overlay] }]);
    });
  });

  test("shows members the list without edit buttons", async () => {
    fakeServer([ENROLL]);
    await renderInApp(<CallsToActionCard orgId={TEST_ORG.id} videoId="vid_1" canManage={false} />, { role: "member" });

    expect(await screen.findByText("End screen · example.com/course")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add call to action" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Enroll" })).toBeNull();
  });
});
