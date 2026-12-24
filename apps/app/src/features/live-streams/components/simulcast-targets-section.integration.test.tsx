// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import { SimulcastTargetsSection } from "#app/features/live-streams/components/simulcast-targets-section";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const STREAM_ID = "ls_keynote";
const STREAM_KEY = "abcd-efgh-ijkl-mnop-qrst";
const BASE = `/api/v1/live-streams/${STREAM_ID}`;

function target(overrides: Partial<SimulcastTarget> = {}): SimulcastTarget {
  return {
    id: "sct_youtube",
    liveStreamId: STREAM_ID,
    name: "YouTube",
    url: "rtmp://a.rtmp.youtube.com/live2",
    streamKeyHint: "••••qrst",
    enabled: true,
    status: "live",
    lastError: null,
    statusChangedAt: new Date("2026-12-09T10:00:00Z"),
    createdAt: new Date("2026-12-09T10:00:00Z"),
    updatedAt: new Date("2026-12-09T10:00:00Z"),
    ...overrides,
  };
}

const CreateBodySchema = z.object({ name: z.string(), url: z.string(), streamKey: z.string(), enabled: z.boolean() });

/** A fake API whose targets change as the section edits them, like the real one. */
function fakeLiveServer(initial: SimulcastTarget[]) {
  const targets = [...initial];
  const api = installFakeApi()
    .on("GET", `${BASE}/simulcast-targets`, () => reply({ simulcastTargets: targets }))
    .on("POST", `${BASE}/simulcast-targets`, ({ body }) => {
      const { name, url, enabled } = CreateBodySchema.parse(body);
      const created = target({ id: "sct_new", name, url, enabled, status: "starting", streamKeyHint: "••••qrst" });
      targets.push(created);
      return reply(created);
    })
    .on("PATCH", `${BASE}/simulcast-targets/:targetId`, ({ body }, { targetId }) => {
      const index = targets.findIndex((t) => t.id === targetId);
      const current = targets[index];
      if (!current) return failure(404, "Simulcast target not found");
      const updated = { ...current, ...z.object({ name: z.string(), enabled: z.boolean() }).parse(body) };
      targets[index] = updated;
      return reply(updated);
    })
    .on("POST", `${BASE}/simulcast-targets/:targetId/reconnect`, (_request, { targetId }) => {
      const index = targets.findIndex((t) => t.id === targetId);
      const current = targets[index];
      if (!current) return failure(404, "Simulcast target not found");
      const reconnected = { ...current, status: "idle" as const, lastError: null };
      targets[index] = reconnected;
      return reply(reconnected);
    })
    .on("DELETE", `${BASE}/simulcast-targets/:targetId`, (_request, { targetId }) => {
      const index = targets.findIndex((t) => t.id === targetId);
      if (index === -1) return failure(404, "Simulcast target not found");
      targets.splice(index, 1);
      return reply({ status: "deleted", id: targetId });
    });
  return { api, targets };
}

function rowOf(name: string) {
  const row = screen.getAllByTestId("simulcast-target").find((element) => within(element).queryByText(name) !== null);
  if (!row) throw new Error(`No simulcast target row shows ${name}`);
  return within(row);
}

describe("Simulcast targets", () => {
  test("lists the targets with their status, server and last error", async () => {
    fakeLiveServer([
      target(),
      target({
        id: "sct_twitch",
        name: "Twitch",
        url: "rtmp://live.twitch.tv/app",
        streamKeyHint: "••••WxYz",
        status: "retrying",
        lastError: "FFmpeg exited with code 1: Connection reset by peer",
      }),
    ]);
    await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);

    await screen.findByText("YouTube");
    expect(rowOf("YouTube").getByText("Live")).toBeVisible();
    expect(rowOf("YouTube").getByText("rtmp://a.rtmp.youtube.com/live2")).toBeVisible();
    expect(rowOf("Twitch").getByText("Retrying")).toBeVisible();
    expect(rowOf("Twitch").getByText("FFmpeg exited with code 1: Connection reset by peer")).toBeVisible();
  });

  test("adds a target and never shows its key again", async () => {
    const { api } = fakeLiveServer([]);
    const { user } = await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);
    await screen.findByText("This stream plays only through Vidcastx.");

    await user.click(screen.getByRole("button", { name: "Add target" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a simulcast target" });
    await user.type(within(dialog).getByLabelText("Name"), "YouTube");
    await user.type(within(dialog).getByLabelText("Server address"), "rtmp://a.rtmp.youtube.com/live2");
    await user.type(within(dialog).getByLabelText("Stream key"), STREAM_KEY);
    await user.click(within(dialog).getByRole("button", { name: "Add target" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("POST", `${BASE}/simulcast-targets`).map((request) => request.body)).toEqual([
      { name: "YouTube", url: "rtmp://a.rtmp.youtube.com/live2", streamKey: STREAM_KEY, enabled: true },
    ]);
    expect(await screen.findByText("Starting")).toBeVisible();
    expect(document.body).not.toHaveTextContent(STREAM_KEY);
  });

  test("refuses a server that is not RTMP before asking the API", async () => {
    const { api } = fakeLiveServer([]);
    const { user } = await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);
    await screen.findByText("This stream plays only through Vidcastx.");

    await user.click(screen.getByRole("button", { name: "Add target" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "YouTube");
    await user.type(within(dialog).getByLabelText("Server address"), "https://youtube.com");
    await user.type(within(dialog).getByLabelText("Stream key"), STREAM_KEY);
    await user.click(within(dialog).getByRole("button", { name: "Add target" }));

    expect(
      await within(dialog).findByText("Enter a server address that starts with rtmp:// or rtmps://"),
    ).toBeVisible();
    expect(api.requestsTo("POST", `${BASE}/simulcast-targets`)).toHaveLength(0);
  });

  test("edits a target without sending its key unless a new one is typed", async () => {
    const { api } = fakeLiveServer([target()]);
    const { user } = await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);
    await screen.findByText("YouTube");

    await user.click(screen.getByRole("button", { name: "Actions for YouTube" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit “YouTube”" });
    expect(within(dialog).getByLabelText("Stream key")).toHaveValue("");
    expect(within(dialog).getByText("Stored encrypted, ends in qrst. Leave empty to keep it.")).toBeVisible();
    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "YouTube main");
    await user.click(within(dialog).getByRole("switch", { name: "Forward while live" }));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${BASE}/simulcast-targets/sct_youtube`)).toHaveLength(1);
    });
    expect(api.requestsTo("PATCH", `${BASE}/simulcast-targets/sct_youtube`)[0]?.body).toEqual({
      name: "YouTube main",
      url: "rtmp://a.rtmp.youtube.com/live2",
      enabled: false,
    });
    expect(await screen.findByText("YouTube main")).toBeVisible();
    expect(rowOf("YouTube main").getByText("Disabled")).toBeVisible();
  });

  test("removes a target after confirming", async () => {
    const { api } = fakeLiveServer([target()]);
    const { user } = await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);
    await screen.findByText("YouTube");

    await user.click(screen.getByRole("button", { name: "Actions for YouTube" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Remove “YouTube”?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove target" }));

    expect(await screen.findByText("This stream plays only through Vidcastx.")).toBeVisible();
    expect(api.requestsTo("DELETE", `${BASE}/simulcast-targets/sct_youtube`)).toHaveLength(1);
  });

  test("reconnects a failed target, and offers it only for failed ones (KNOWN-05)", async () => {
    const { api } = fakeLiveServer([
      target(),
      target({ id: "sct_twitch", name: "Twitch", status: "failed", lastError: "3 failures in a row" }),
    ]);
    const { user } = await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />);
    await screen.findByText("Twitch");

    expect(screen.queryByRole("button", { name: "Reconnect YouTube" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reconnect Twitch" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${BASE}/simulcast-targets/sct_twitch/reconnect`)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Reconnect Twitch" })).not.toBeInTheDocument();
    });
  });

  test("shows members the targets without the controls to change them", async () => {
    fakeLiveServer([target()]);
    await renderInApp(<SimulcastTargetsSection liveStreamId={STREAM_ID} />, { role: "member" });
    await screen.findByText("YouTube");

    expect(screen.queryByRole("button", { name: "Add target" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for YouTube" })).not.toBeInTheDocument();
  });
});
