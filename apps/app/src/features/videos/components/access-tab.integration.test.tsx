// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { ShareLink } from "#app/features/videos/types";
import { AccessTab } from "#app/features/videos/components/access-tab";
import { installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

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

function shareLink(overrides: Partial<ShareLink> = {}): ShareLink {
  return {
    id: "shl_acme",
    playbackId: "pb_weekly",
    label: "Acme review",
    expiresAt: new Date("2026-12-17T10:00:00Z"),
    revokedAt: null,
    createdAt: new Date("2026-12-10T10:00:00Z"),
    createdBy: { name: "Ada Admin", email: "ada@example.com" },
    ...overrides,
  };
}

const LINKS = "/api/v1/videos/vid_1/share-links";

/** A fake API whose share links change as they are revoked, like the real one. */
function fakeServer(current: Record<string, unknown> = stored, initial: ShareLink[] = []) {
  const links = [...initial];
  const revoke = (id: string | undefined) => {
    let revoked = 0;
    for (const [index, link] of links.entries()) {
      if (link.revokedAt !== null || (id !== undefined && link.id !== id)) continue;
      links[index] = { ...link, revokedAt: new Date("2026-12-11T10:00:00Z") };
      revoked += 1;
    }
    return reply({ status: "revoked", revoked });
  };
  return installFakeApi()
    .on("GET", SETTINGS, reply(current))
    .on("PATCH", SETTINGS, ({ body }) =>
      reply(
        typeof body === "object" && body !== null
          ? { ...current, ...body, hasPassword: "password" in body || current.hasPassword }
          : current,
      ),
    )
    .on("PATCH", "/api/v1/videos/vid_1", reply(videoDetail({ id: "vid_1" })))
    .on("GET", "/api/v1/videos/vid_1/playback-ids", reply({ playbackIds: [] }))
    .on("GET", LINKS, () => reply({ shareLinks: links }))
    .on("DELETE", LINKS, () => revoke(undefined))
    .on("DELETE", `${LINKS}/:linkId`, (_request, { linkId }) => revoke(linkId));
}

function patches(api: ReturnType<typeof fakeServer>) {
  return api.requestsTo("PATCH", SETTINGS).map((request) => request.body);
}

function renderTab(video = VIDEO, options?: Parameters<typeof renderInApp>[1]) {
  return renderInApp(<AccessTab video={video} onChangeSchedule={vi.fn()} />, options);
}

const save = () => screen.getByRole("button", { name: "Save changes" });

describe("Access tab", () => {
  test("protects a private video with a password (MKT-17)", async () => {
    const api = fakeServer();
    const { user } = await renderTab();

    await user.click(await screen.findByRole("radio", { name: /^Password/ }));
    await user.type(screen.getByLabelText("Password"), "letmein");
    await user.click(save());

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
    const { user } = await renderTab();

    await user.click(await screen.findByRole("radio", { name: /^Password/ }));
    await user.click(save());

    expect(await screen.findByText("Set a password to protect the video with")).toBeVisible();
    expect(patches(api)).toHaveLength(0);
  });

  test("keeps the password already set when the field is left empty", async () => {
    const api = fakeServer({ ...stored, access: "password", hasPassword: true });
    const { user } = await renderTab();

    expect(await screen.findByLabelText("New password (optional)")).toHaveValue("");
    await user.selectOptions(screen.getByLabelText("Watch page"), "off");
    await user.click(save());

    await waitFor(() => {
      expect(patches(api)).toEqual([expect.objectContaining({ access: "password", watchPageEnabled: false })]);
    });
    expect(patches(api)[0]).not.toHaveProperty("password");
  });

  test("locks the embed to its own domains and blocks a network (MKT-03, MKT-06)", async () => {
    const api = fakeServer();
    const { user } = await renderTab();

    await user.click(await screen.findByRole("switch", { name: "Own list of sites" }));
    await user.type(screen.getByLabelText("Allowed sites"), "course.example.com");
    await user.click(screen.getByRole("switch", { name: "Own list of networks" }));
    await user.type(screen.getByLabelText("Blocked addresses"), "198.51.100.0/24");
    await user.click(save());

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

  test("makes the video public when saved, and not before", async () => {
    const api = fakeServer();
    const { user } = await renderTab();

    await user.click(await screen.findByRole("radio", { name: /^Public/ }));
    expect(api.requestsTo("PATCH", "/api/v1/videos/vid_1")).toHaveLength(0);
    await user.click(save());

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/videos/vid_1").map((request) => request.body)).toEqual([
        { visibility: "public" },
      ]);
    });
    expect(patches(api)[0]).not.toHaveProperty("access");
  });

  test("lists the links handed out, and revokes one", async () => {
    const api = fakeServer(stored, [
      shareLink(),
      shareLink({ id: "shl_old", label: null, createdBy: null, revokedAt: new Date("2026-12-09T10:00:00Z") }),
    ]);
    const { user } = await renderTab();

    const table = await screen.findByRole("table", { name: "Links handed out" });
    expect(within(table).getByRole("row", { name: /Acme review.*Ada Admin/ })).toBeVisible();
    expect(within(table).getByText("Revoked")).toBeVisible();
    // One active link: nothing to revoke all at once.
    expect(screen.queryByRole("button", { name: "Revoke all" })).not.toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Revoke Acme review" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this link?" });
    await user.click(within(confirm).getByRole("button", { name: "Revoke link" }));

    await waitFor(() => {
      expect(within(table).getAllByText("Revoked")).toHaveLength(2);
    });
    expect(api.requestsTo("DELETE", `${LINKS}/:linkId`).map((request) => request.path)).toEqual([
      "/api/v1/videos/vid_1/share-links/shl_acme",
    ]);
  });

  test("revokes every link at once", async () => {
    const api = fakeServer(stored, [shareLink(), shareLink({ id: "shl_b", label: "Board" })]);
    const { user } = await renderTab();

    await screen.findByRole("table", { name: "Links handed out" });
    await user.click(screen.getByRole("button", { name: "Revoke all" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke every link?" });
    expect(within(confirm).getByText(/The 2 links of this video that still work/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Revoke all" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", LINKS)).toHaveLength(1);
    });
  });

  test("shows members the settings read-only", async () => {
    fakeServer();
    await renderTab(videoDetail({ id: "vid_1", canEdit: false }), { role: "member" });

    expect(await screen.findByText("Private, only people with a signed link")).toBeVisible();
    expect(screen.queryByLabelText("Watch page")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add playback ID" })).not.toBeInTheDocument();
    expect(screen.getByText("Only owners and admins can change these.")).toBeVisible();
  });
});
