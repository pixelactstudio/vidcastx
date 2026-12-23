// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { CaptionsCard } from "#app/features/videos/components/captions-card";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp, TEST_ORG } from "#app/test/render";

const CAPTIONS = "/api/v1/videos/vid_1/captions";
const TRANSLATE = `${CAPTIONS}/translate`;

function track(language: string, label: string, source: "generated" | "translated" | "uploaded") {
  return {
    language,
    label,
    source,
    kind: "subtitles",
    default: false,
    forced: false,
    url: `https://objects.example.test/${language}.vtt`,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function vttFile(name = "captions.vtt", body = "WEBVTT\n\n00:00.000 --> 00:02.000\nHola\n") {
  return new File([body], name, { type: "text/vtt" });
}

/**
 * Chooses a file the way the browser's file picker does. The drop zone's native input is hidden (people
 * press "Choose file" or drop), so the pointer check that would refuse a hidden element is off.
 */
async function chooseVtt(file = vttFile()) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("The captions form has no file input");
  await userEvent.setup({ pointerEventsCheck: 0, applyAccept: false }).upload(input, file);
}

describe("Captions card", () => {
  test("lists the tracks with their source", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }));
    await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    const link = await screen.findByRole("link", { name: /English/ });
    expect(link).toHaveAttribute("href", "https://objects.example.test/en.vtt");
    expect(screen.getByText("Auto-generated")).toBeVisible();
  });

  test("makes a track the default and marks it as closed captions (CFGO-05)", async () => {
    const english = track("en", "English", "uploaded");
    const api = installFakeApi()
      .on("GET", CAPTIONS, () => reply({ captions: [english] }))
      .on("PATCH", `${CAPTIONS}/:language`, ({ body }) => {
        Object.assign(english, body);
        return reply(english);
      });
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Settings of the English captions" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Show by default" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${CAPTIONS}/:language`).map((request) => request.body)).toEqual([
        { default: true },
      ]);
    });
    expect(await screen.findByText("Default")).toBeVisible();

    // Checkbox items leave the menu open: close it, then open it again once the change has settled.
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    const settings = screen.getByRole("button", { name: "Settings of the English captions" });
    await waitFor(() => {
      expect(settings).toBeEnabled();
    });
    await user.click(settings);
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Closed captions (SDH)" }));
    expect(await screen.findByText(/SDH/, { selector: "li span" })).toBeVisible();
    expect(api.requestsTo("PATCH", `${CAPTIONS}/:language`).at(-1)?.body).toEqual({ kind: "captions" });
  });

  test("uploads a WebVTT file for a language and leaves an empty label to the API", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [] }))
      .on("POST", CAPTIONS, reply(track("es", "Spanish", "uploaded")));
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    expect(await screen.findByText("No caption tracks yet.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Upload .vtt" }));
    await user.type(await screen.findByLabelText("Language"), "es");
    await chooseVtt();
    expect(await screen.findByText("captions.vtt")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Upload" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", CAPTIONS)).toHaveLength(1);
    });
    expect(api.requestsTo("POST", CAPTIONS)[0]?.body).toEqual({
      language: "es",
      vtt: "WEBVTT\n\n00:00.000 --> 00:02.000\nHola\n",
    });
  });

  test("asks for a file and a language code before uploading", async () => {
    const api = installFakeApi().on("GET", CAPTIONS, reply({ captions: [] }));
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Upload .vtt" }));
    await user.type(await screen.findByLabelText("Language"), "es");
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("Choose a WebVTT (.vtt) or SubRip (.srt) file")).toBeVisible();

    await user.clear(screen.getByLabelText("Language"));
    await user.type(screen.getByLabelText("Language"), "Spanish");
    await chooseVtt();
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByText("Use a language code such as en or pt-BR")).toBeVisible();
    expect(api.requestsTo("POST", CAPTIONS)).toHaveLength(0);
  });

  test("deletes a track after confirming", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "uploaded")] }))
      .on("DELETE", `${CAPTIONS}/:language`, reply({ status: "deleted", language: "en" }));
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await user.click(await screen.findByRole("button", { name: "Settings of the English captions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete track" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${CAPTIONS}/en`)).toHaveLength(1);
    });
  });

  test("hides uploading and deleting from members", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }));
    await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage={false} />, { role: "member" });

    expect(await screen.findByText("Only owners and admins can upload, translate or delete captions.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Upload .vtt" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Translate" })).toBeNull();
  });

  test("asks for translations into the languages typed, one request for all of them", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }))
      .on("POST", TRANSLATE, reply({ status: "queued", languages: ["es", "fr"] }));
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await screen.findByRole("list", { name: "Caption tracks" });
    await user.click(screen.getByRole("button", { name: "Translate" }));
    await user.type(await screen.findByLabelText("Translate into"), "es, fr es");
    await user.click(screen.getByRole("button", { name: "Translate 2 languages" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", TRANSLATE)).toHaveLength(1);
    });
    expect(api.requestsTo("POST", TRANSLATE)[0]?.body).toEqual({ languages: ["es", "fr"] });
  });

  test("checks the language codes and shows why the API refused", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "uploaded")] }))
      .on("POST", TRANSLATE, failure(409, "AI translation is not configured on this server"));
    const { user } = await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage />);

    await screen.findByRole("list", { name: "Caption tracks" });
    await user.click(screen.getByRole("button", { name: "Translate" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Translate into"), "Spanish");
    await user.click(dialog.getByRole("button", { name: "Translate" }));
    expect(await screen.findByText("Use language codes such as es or pt-BR, separated by commas")).toBeVisible();
    expect(api.requestsTo("POST", TRANSLATE)).toHaveLength(0);

    await user.clear(screen.getByLabelText("Translate into"));
    await user.click(dialog.getByRole("button", { name: "Spanish · es" }));
    await user.click(dialog.getByRole("button", { name: "Translate" }));
    // The form shows it next to the field (the toast may show it too).
    expect(await screen.findAllByText("AI translation is not configured on this server")).not.toHaveLength(0);
  });

  test("offers translation only once there is a track to translate", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [] }));
    await renderInApp(<CaptionsCard orgId={TEST_ORG.id} videoId="vid_1" canManage translating />);

    expect(await screen.findByText("No caption tracks yet.")).toBeVisible();
    expect(screen.getByText("Translating…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Translate" })).toBeDisabled();
  });
});
