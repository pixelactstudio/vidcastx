// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import type { AudioTrack, VideoDetail } from "#app/features/videos/types";
import type { FakeApi } from "#app/test/fake-api";
import { AudioTracks } from "#app/features/videos/components/audio-tracks";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

const TRACKS = "/api/v1/videos/vid_weekly/audio-tracks";
const UPLOAD_URL = "https://objects.example.test/bucket/audio-tracks/atr_new.m4a?put=1";

function track(overrides: Partial<AudioTrack>): AudioTrack {
  return {
    id: "atr_main",
    name: "English",
    language: "en",
    role: "main",
    source: "source",
    status: "ready",
    channels: 2,
    isDefault: true,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

/** A fake API whose audio tracks change as tracks are added, completed, updated and deleted. */
function fakeTrackServer(initial: AudioTrack[]): FakeApi {
  const tracks = [...initial];
  return installFakeApi()
    .on("GET", TRACKS, () => reply({ audioTracks: tracks }))
    .on("POST", TRACKS, ({ body }) => {
      const fields = typeof body === "object" && body !== null ? body : {};
      const created = track({
        id: "atr_new",
        name: "name" in fields && typeof fields.name === "string" ? fields.name : "Track 2",
        language: "language" in fields && typeof fields.language === "string" ? fields.language : null,
        role: "dub",
        source: "upload",
        status: "waiting",
        isDefault: false,
      });
      tracks.push(created);
      return reply({ audioTrack: created, upload: { url: UPLOAD_URL, headers: { "Content-Type": "audio/mp4" } } });
    })
    .on("PUT", "/bucket/audio-tracks/atr_new.m4a", reply(null))
    .on("POST", `${TRACKS}/:trackId/complete`, (_request, { trackId }) => {
      const found = tracks.find((item) => item.id === trackId);
      if (!found) return failure(404, "Audio track not found");
      found.status = "preparing";
      return reply({ status: "preparing", audioTrackId: trackId });
    })
    .on("PATCH", `${TRACKS}/:trackId`, (_request, { trackId }) => {
      for (const item of tracks) item.isDefault = item.id === trackId;
      return reply({ status: "updated", audioTrackId: trackId });
    })
    .on("DELETE", `${TRACKS}/:trackId`, (_request, { trackId }) => {
      const index = tracks.findIndex((item) => item.id === trackId);
      if (index === -1) return failure(404, "Audio track not found");
      tracks.splice(index, 1);
      return reply({ status: "deleted", audioTrackId: trackId });
    });
}

/** Chooses a file through the drop zone's hidden input, as the browser's picker does. */
async function chooseAudio(file: File) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("The audio track form has no file input");
  await userEvent.setup({ pointerEventsCheck: 0, applyAccept: false }).upload(input, file);
}

function panel(canManage = true, overrides: Partial<VideoDetail> = {}) {
  return <AudioTracks video={videoDetail(overrides)} canManage={canManage} />;
}

function tracksTable() {
  return within(screen.getByRole("table", { name: "Audio tracks" }));
}

function espanolMenu() {
  return tracksTable().getByRole("button", { name: "Settings of the Español audio" });
}

async function findTracksTable() {
  return within(await screen.findByRole("table", { name: "Audio tracks" }));
}

describe("Audio tracks", () => {
  test("lists the file's tracks and the uploaded ones with their role", async () => {
    fakeTrackServer([
      track({}),
      track({ id: "atr_ad", name: "Audio description", role: "description", isDefault: false }),
      track({ id: "atr_es", name: "Español", language: "es", role: "dub", source: "upload", isDefault: false }),
    ]);
    await renderInApp(panel());

    await screen.findByText("Ready, default");
    const [, main, description, dub] = tracksTable().getAllByRole("row");
    expect(main).toHaveTextContent(/English.*Main · en.*The film.*Ready, default/);
    expect(description).toHaveTextContent(/Audio description · en.*The film.*Ready/);
    expect(dub).toHaveTextContent(/Español.*Dub · es.*Uploaded.*Ready/);
    // The film's own default track has nothing to change.
    expect(tracksTable().queryByRole("button", { name: "Settings of the English audio" })).not.toBeInTheDocument();
    expect(tracksTable().getByRole("button", { name: "Settings of the Español audio" })).toBeVisible();
  });

  test("uploads a dub: creates the track, sends the file to storage and completes it", async () => {
    const api = fakeTrackServer([track({})]);
    const { user } = await renderInApp(panel());
    await findTracksTable();

    await user.click(screen.getByRole("button", { name: "Add audio track" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Name (optional)"), "Español");
    await user.type(dialog.getByLabelText("Language (optional)"), "es");
    await chooseAudio(new File(["audio"], "spanish.m4a", { type: "audio/mp4" }));
    await user.click(dialog.getByRole("button", { name: "Add audio track" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${TRACKS}/:trackId/complete`)).toHaveLength(1);
    });
    expect(api.requestsTo("POST", TRACKS).map((request) => request.body)).toEqual([
      { filename: "spanish.m4a", contentType: "audio/mp4", size: 5, role: "dub", name: "Español", language: "es" },
    ]);
    expect(api.requestsTo("PUT", "/bucket/audio-tracks/atr_new.m4a")).toHaveLength(1);
    expect(await screen.findAllByText("Preparing")).not.toHaveLength(0);
  });

  test("refuses to upload without a file or with a bad language code", async () => {
    const api = fakeTrackServer([track({})]);
    const { user } = await renderInApp(panel());
    await findTracksTable();

    await user.click(screen.getByRole("button", { name: "Add audio track" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Add audio track" }));
    expect(await screen.findByText("Choose an audio file")).toBeVisible();

    await user.type(dialog.getByLabelText("Language (optional)"), "Spanish");
    await user.click(dialog.getByRole("button", { name: "Add audio track" }));
    expect(await screen.findByText("Use a language code such as es or pt-BR")).toBeVisible();
    expect(api.requestsTo("POST", TRACKS)).toHaveLength(0);
  });

  test("shows the API's refusal next to the form", async () => {
    fakeTrackServer([track({})]).on("POST", TRACKS, failure(409, "An encrypted video takes no uploaded audio tracks"));
    const { user } = await renderInApp(panel());
    await findTracksTable();

    await user.click(screen.getByRole("button", { name: "Add audio track" }));
    const dialog = within(await screen.findByRole("dialog"));
    await chooseAudio(new File(["audio"], "dub.mp3", { type: "audio/mpeg" }));
    await user.click(dialog.getByRole("button", { name: "Add audio track" }));

    expect(await screen.findAllByText("An encrypted video takes no uploaded audio tracks")).not.toHaveLength(0);
  });

  test("makes an uploaded track the default and deletes it", async () => {
    const api = fakeTrackServer([
      track({}),
      track({ id: "atr_es", name: "Español", language: "es", role: "dub", source: "upload", isDefault: false }),
    ]);
    const { user } = await renderInApp(panel());
    await findTracksTable();
    await user.click(await screen.findByText("Ready, default").then(espanolMenu));
    await user.click(await screen.findByRole("menuitem", { name: "Make default" }));
    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${TRACKS}/atr_es`).map((request) => request.body)).toEqual([{ isDefault: true }]);
    });

    await user.click(espanolMenu());
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete track" }));
    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${TRACKS}/atr_es`)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByText("Español")).not.toBeInTheDocument();
    });
  });

  test("shows no way to add a track when the video takes none, and no actions to members", async () => {
    fakeTrackServer([track({ id: "atr_es", name: "Español", source: "upload", isDefault: false })]);
    await renderInApp(panel(false), { role: "member" });

    await screen.findAllByText("Español");
    expect(screen.queryByRole("button", { name: "Add audio track" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings of the Español audio" })).not.toBeInTheDocument();
  });

  test("says when a file has only sound", async () => {
    fakeTrackServer([]);
    await renderInApp(panel(true, { hasVideo: false }));

    expect(await screen.findByText("A file with sound only has one track.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add audio track" })).not.toBeInTheDocument();
  });
});
