// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ViewerAccessCard } from "#app/features/videos/components/viewer-access-card";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp, TEST_ORG } from "#app/test/render";

const SETTINGS = "/api/v1/videos/vid_1/viewer-settings";
const VIDEO = videoDetail({ id: "vid_1" });

const stored = {
  access: "token",
  hasPassword: false,
  watchPageEnabled: null,
  embedEnabled: null,
  embedDomains: null,
  ipAllowList: null,
  ipDenyList: null,
  callsToAction: [],
  effective: { watchPage: true, embed: true, embedDomains: [], ipAllowList: [], ipDenyList: [] },
};

function fakeServer(current: Record<string, unknown> = stored) {
  return installFakeApi()
    .on("GET", SETTINGS, reply(current))
    .on("PATCH", SETTINGS, ({ body }) =>
      reply(
        typeof body === "object" && body !== null
          ? { ...current, ...body, hasPassword: "password" in body || current.hasPassword }
          : current,
      ),
    );
}

function patches(api: ReturnType<typeof fakeServer>) {
  return api.requestsTo("PATCH", SETTINGS).map((request) => request.body);
}

describe("Viewer access card", () => {
  test("protects a private video with a password (MKT-17)", async () => {
    const api = fakeServer();
    const { user } = await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage />);

    await user.click(await screen.findByRole("radio", { name: /^Anyone with the password/ }));
    await user.type(screen.getByLabelText("Password"), "letmein");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(patches(api)).toEqual([
        {
          access: "password",
          password: "letmein",
          watchPageEnabled: null,
          embedEnabled: null,
          embedDomains: null,
          ipAllowList: null,
          ipDenyList: null,
        },
      ]);
    });
  });

  test("asks for a password before switching to password access", async () => {
    const api = fakeServer();
    const { user } = await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage />);

    await user.click(await screen.findByRole("radio", { name: /^Anyone with the password/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Set a password to protect the video with")).toBeVisible();
    expect(patches(api)).toHaveLength(0);
  });

  test("keeps the password already set when the field is left empty", async () => {
    const api = fakeServer({ ...stored, access: "password", hasPassword: true });
    const { user } = await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage />);

    expect(await screen.findByLabelText("New password")).toHaveValue("");
    await user.selectOptions(screen.getByLabelText("Watch page"), "off");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(patches(api)).toEqual([expect.objectContaining({ access: "password", watchPageEnabled: false })]);
    });
    expect(patches(api)[0]).not.toHaveProperty("password");
  });

  test("locks the embed to its own domains and blocks a network (MKT-03, MKT-06)", async () => {
    const api = fakeServer();
    const { user } = await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage />);

    await user.click(await screen.findByRole("switch", { name: "Choose this video's embed domains" }));
    await user.type(screen.getByLabelText("Allowed embed domains"), "course.example.com{Enter}");
    await user.click(screen.getByRole("switch", { name: "Choose this video's networks" }));
    await user.type(screen.getByLabelText("Blocked addresses"), "198.51.100.0/24");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(patches(api)).toEqual([
        expect.objectContaining({
          embedDomains: ["course.example.com"],
          ipAllowList: [],
          ipDenyList: ["198.51.100.0/24"],
        }),
      ]);
    });
  });

  test("makes the video public at once", async () => {
    const api = fakeServer().on("PATCH", "/api/v1/videos/vid_1", reply(videoDetail({ id: "vid_1" })));
    const { user } = await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage />);

    await user.click(await screen.findByRole("radio", { name: "Public" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_1").map((request) => request.body)).toEqual([
        { visibility: "public" },
      ]);
    });
  });

  test("shows members the settings read-only", async () => {
    fakeServer();
    await renderInApp(<ViewerAccessCard orgId={TEST_ORG.id} video={VIDEO} canManage={false} />, {
      role: "member",
    });

    expect(await screen.findByLabelText("Watch page")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByText("Only owners and admins can change these.")).toBeVisible();
  });
});
