// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { CaptionsList } from "#app/features/videos/components/captions-list";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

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
    reviewed: false,
    reviewedAt: null,
    reviewedBy: null,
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
 * press "Choose a file" or drop), so the pointer check that would refuse a hidden element is off.
 */
async function chooseVtt(file = vttFile()) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("The captions form has no file input");
  await userEvent.setup({ pointerEventsCheck: 0, applyAccept: false }).upload(input, file);
}

describe("Captions list", () => {
  test("lists each track with who made it, and opens one to review", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }));
    const onEdit = vi.fn();
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={onEdit} />);

    const table = await screen.findByRole("table", { name: "Caption tracks" });
    expect(within(table).getByRole("row", { name: /English.*AI.*Not reviewed/ })).toBeVisible();
    await user.click(within(table).getByRole("button", { name: "Review the English captions" }));
    expect(onEdit).toHaveBeenCalledWith("en");
  });

  test("makes a track the default and marks it as closed captions (CFGO-05)", async () => {
    const english = track("en", "English", "uploaded");
    const api = installFakeApi()
      .on("GET", CAPTIONS, () => reply({ captions: [english] }))
      .on("PATCH", `${CAPTIONS}/:language`, ({ body }) => {
        Object.assign(english, body);
        return reply(english);
      });
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    const table = await screen.findByRole("table", { name: "Caption tracks" });
    await user.click(within(table).getByRole("button", { name: "Settings of the English captions" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Show by default" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", `${CAPTIONS}/:language`).map((request) => request.body)).toEqual([
        { default: true },
      ]);
    });
    expect(await within(table).findByText("en · Shown by default")).toBeVisible();

    // Checkbox items leave the menu open: close it, then open it again once the change has settled.
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    const settings = within(table).getByRole("button", { name: "Settings of the English captions" });
    await waitFor(() => {
      expect(settings).toBeEnabled();
    });
    await user.click(settings);
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Closed captions (SDH)" }));
    expect(await within(table).findByText("en · Shown by default · SDH")).toBeVisible();
    expect(api.requestsTo("PATCH", `${CAPTIONS}/:language`).at(-1)?.body).toEqual({ kind: "captions" });
  });

  test("uploads a WebVTT file for a language and leaves an empty label to the API", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [] }))
      .on("POST", CAPTIONS, reply(track("es", "Spanish", "uploaded")));
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Upload captions" }));
    await user.type(await screen.findByLabelText("Language"), "es");
    await chooseVtt();
    expect(await screen.findByText("captions.vtt")).toBeVisible();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Upload captions" }));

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
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Upload captions" }));
    await user.type(await screen.findByLabelText("Language"), "es");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Upload captions" }));
    expect(await screen.findByText("Choose a WebVTT (.vtt) or SubRip (.srt) file")).toBeVisible();

    await user.clear(screen.getByLabelText("Language"));
    await user.type(screen.getByLabelText("Language"), "Spanish");
    await chooseVtt();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Upload captions" }));
    expect(await screen.findByText("Use a language code such as en or pt-BR")).toBeVisible();
    expect(api.requestsTo("POST", CAPTIONS)).toHaveLength(0);
  });

  test("deletes a track after confirming", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "uploaded")] }))
      .on("DELETE", `${CAPTIONS}/:language`, reply({ status: "deleted", language: "en" }));
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    const table = await screen.findByRole("table", { name: "Caption tracks" });
    await user.click(within(table).getByRole("button", { name: "Settings of the English captions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete these captions?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete captions" }));

    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${CAPTIONS}/en`)).toHaveLength(1);
    });
  });

  test("offers members the downloads and nothing else", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }));
    await renderInApp(<CaptionsList videoId="vid_1" canManage={false} onEdit={vi.fn()} />, { role: "member" });

    expect(
      await screen.findByText("Only owners and admins can upload, translate, correct or delete captions."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings of the English captions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Translate" })).toBeNull();
  });

  test("offers no translation where the server has no AI", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [track("en", "English", "uploaded")] }));
    await renderInApp(<CaptionsList videoId="vid_1" canManage canTranslate={false} onEdit={vi.fn()} />);

    await screen.findByRole("table", { name: "Caption tracks" });
    expect(screen.getByRole("button", { name: "Upload" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Translate" })).toBeNull();
  });

  test("asks for translations into the languages typed, one request for all of them", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "generated")] }))
      .on("POST", TRANSLATE, reply({ status: "queued", languages: ["es", "fr"] }));
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    await screen.findByRole("table", { name: "Caption tracks" });
    await user.click(screen.getByRole("button", { name: "Translate" }));
    await user.type(await screen.findByLabelText("Into"), "es, fr es");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Translate" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", TRANSLATE)).toHaveLength(1);
    });
    expect(api.requestsTo("POST", TRANSLATE)[0]?.body).toEqual({ languages: ["es", "fr"] });
  });

  test("checks the language codes and shows why the API refused", async () => {
    const api = installFakeApi()
      .on("GET", CAPTIONS, reply({ captions: [track("en", "English", "uploaded")] }))
      .on("POST", TRANSLATE, failure(409, "AI translation is not configured on this server"));
    const { user } = await renderInApp(<CaptionsList videoId="vid_1" canManage onEdit={vi.fn()} />);

    await screen.findByRole("table", { name: "Caption tracks" });
    await user.click(screen.getByRole("button", { name: "Translate" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Into"), "Spanish");
    await user.click(dialog.getByRole("button", { name: "Translate" }));
    expect(await screen.findByText("Use language codes such as es or pt-BR, separated by commas")).toBeVisible();
    expect(api.requestsTo("POST", TRANSLATE)).toHaveLength(0);

    await user.clear(screen.getByLabelText("Into"));
    await user.click(dialog.getByRole("button", { name: "Spanish · es" }));
    await user.click(dialog.getByRole("button", { name: "Translate" }));
    // The form shows it next to the field (the toast may show it too).
    expect(await screen.findAllByText("AI translation is not configured on this server")).not.toHaveLength(0);
  });

  test("asks for a file first, and says what is on its way", async () => {
    installFakeApi().on("GET", CAPTIONS, reply({ captions: [] }));
    await renderInApp(<CaptionsList videoId="vid_1" canManage translating={["es"]} onEdit={vi.fn()} />);

    expect(await screen.findByText("No captions yet")).toBeVisible();
    expect(screen.getByText("Spanish is being translated")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Translate" })).toBeNull();
  });
});
