// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, describe, expect, test, vi } from "vitest";

import type { BrowseResult } from "#app/features/library/types";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { queryKeys } from "#app/lib/query-keys";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { installFakeS3 } from "#app/test/fake-s3";
import { videoDetail } from "#app/test/fixtures";
import { renderInApp, TEST_ORG } from "#app/test/render";

const ROUTES = ["/videos/$videoId", "/library"];
const VIDEO = "/api/v1/videos/vid_new";

function emptyFolder(ancestors: BrowseResult["ancestors"] = []): BrowseResult {
  return {
    folder: null,
    folders: [],
    pinnedFolders: [],
    videos: [],
    pinnedVideos: [],
    ancestors,
    nextCursor: null,
    videoCount: 0,
  };
}

function clip(name = "Team sync.final.mp4") {
  return new File(["frame data"], name, { type: "video/mp4" });
}

/** A fake API that walks a draft through the upload steps the browser takes. */
function fakeUploadServer() {
  return installFakeApi()
    .on("GET", "/api/v1/folders/browse", ({ query }) =>
      reply(
        query.get("parentId") === "fld_marketing"
          ? emptyFolder([{ id: "fld_marketing", name: "Marketing", parentId: null }])
          : emptyFolder(),
      ),
    )
    .on("POST", "/api/v1/videos", reply({ status: "created", data: videoDetail({ id: "vid_new", status: "draft" }) }))
    .on("POST", `${VIDEO}/multipart/init`, reply({ uploadId: "up_1", key: "raw/org_test/vid_new" }))
    .on("GET", `${VIDEO}/multipart/sign-part`, ({ query }) =>
      reply({
        url: `https://objects.example.test/vid_new?partNumber=${query.get("partNumber") ?? ""}`,
        headers: { "Content-Type": "video/mp4" },
      }),
    )
    .on("POST", `${VIDEO}/multipart/complete`, reply({ status: "queued", videoId: "vid_new" }))
    .on("DELETE", `${VIDEO}/multipart/abort`, reply({ status: "aborted", videoId: "vid_new" }))
    .on("DELETE", `${VIDEO}/permanent`, reply({ status: "deleted", videoId: "vid_new" }));
}

function renderDialog(folderId: string | null = null, onOpenChange = vi.fn()) {
  return renderInApp(<UploadDialog open onOpenChange={onOpenChange} folderId={folderId} />, { paths: ROUTES });
}

/**
 * Chooses files the way the browser's file picker does. The drop zone's native input is hidden (people
 * press "Choose files" or drop), so the pointer check that would refuse a hidden element is off.
 */
async function choose(...files: File[]) {
  const input = await waitFor(() => {
    const found = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!found) throw new Error("The dialog has no file input yet");
    return found;
  });
  await userEvent.setup({ pointerEventsCheck: 0, applyAccept: false }).upload(input, files);
}

// Uppy checks the online status 3 s after it starts and `destroy()` does not cancel that timer: wait it out, or it
// fires after this file's jsdom window is gone and fails the run with "window is not defined".
const UPPY_ONLINE_CHECK_MS = 3000;
afterAll(async () => {
  await new Promise((resolve) => setTimeout(resolve, UPPY_ONLINE_CHECK_MS + 100));
}, UPPY_ONLINE_CHECK_MS + 5000);

describe("Upload dialog", () => {
  test("names the video after the chosen file until the user types a title", async () => {
    fakeUploadServer();
    const { user } = await renderDialog();

    await choose(clip("Team sync.final.mp4"));
    expect(screen.getByLabelText("Title")).toHaveValue("Team sync.final");

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Q4 all-hands");
    await user.click(screen.getByRole("button", { name: "Remove Team sync.final.mp4" }));
    await choose(clip("other.mp4"));
    expect(screen.getByLabelText("Title")).toHaveValue("Q4 all-hands");
  });

  test("asks for a file before uploading", async () => {
    const api = fakeUploadServer();
    const { user } = await renderDialog();

    await user.click(await screen.findByRole("button", { name: "Upload" }));

    expect(await screen.findByText("Choose a video file")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/videos")).toHaveLength(0);
  });

  test("lists a file that is not a video instead of adding it", async () => {
    const api = fakeUploadServer();
    const { user } = await renderDialog();

    await choose(new File(["notes"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByText("1 file was not added")).toBeVisible();
    expect(screen.getByText(/^Choose a video or audio file, such as MP4/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Upload" }));

    expect(await screen.findByText("Choose a video file")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/videos")).toHaveLength(0);
  });

  test("says why each file of one choice was not added, whatever refused it", async () => {
    fakeUploadServer();
    await renderDialog();
    expect(await screen.findByRole("button", { name: "Upload" })).toBeVisible();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();

    await choose(
      new File(["notes"], "notes.txt", { type: "text/plain" }),
      new File([], "empty.mp4", { type: "video/mp4" }),
    );

    expect(await screen.findByText("2 files were not added")).toBeVisible();
    expect(screen.getByText("The file is empty.")).toBeVisible();
  });

  test("uploads the file in parts into the shown folder and offers to open the video", async () => {
    const api = fakeUploadServer();
    const s3 = installFakeS3();
    const { user, queryClient } = await renderDialog("fld_marketing");
    // The new video's own page, open in the cache while its file is on the way.
    const detail = [...queryKeys.videos(TEST_ORG.id), "vid_new", "detail"];
    queryClient.setQueryData(detail, videoDetail({ id: "vid_new", status: "draft" }));

    await choose(clip());
    await user.selectOptions(screen.getByLabelText("Visibility"), "Public");
    await user.click(screen.getByRole("button", { name: "Upload" }));

    expect(await screen.findByText("Team sync.final is uploaded")).toBeVisible();
    await waitFor(() => {
      expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(true);
    });
    expect(api.requestsTo("POST", "/api/v1/videos").map((request) => request.body)).toEqual([
      {
        filename: "Team sync.final.mp4",
        contentType: "video/mp4",
        title: "Team sync.final",
        visibility: "public",
        folderId: "fld_marketing",
      },
    ]);
    expect(api.requestsTo("POST", `${VIDEO}/multipart/init`).map((request) => request.body)).toEqual([
      { contentType: "video/mp4", size: 10 },
    ]);
    expect(s3.parts).toEqual([
      {
        url: "https://objects.example.test/vid_new?partNumber=1",
        bytes: 10,
        headers: { "Content-Type": "video/mp4" },
      },
    ]);
    expect(api.requestsTo("POST", `${VIDEO}/multipart/complete`).map((request) => request.body)).toEqual([
      { uploadId: "up_1", parts: [{ PartNumber: 1, ETag: '"etag-1"' }] },
    ]);
    expect(screen.getByRole("link", { name: "Open video" })).toHaveAttribute("href", "/videos/vid_new");
  });

  test("shows the API's reason when the draft cannot be created", async () => {
    const api = fakeUploadServer().on("POST", "/api/v1/videos", failure(413, "The organization is out of storage"));
    const s3 = installFakeS3();
    const { user } = await renderDialog();

    await choose(clip());
    await user.click(screen.getByRole("button", { name: "Upload" }));

    expect(await screen.findByText("The organization is out of storage")).toBeVisible();
    expect(api.requestsTo("POST", `${VIDEO}/multipart/init`)).toHaveLength(0);
    expect(s3.parts).toHaveLength(0);
  });

  test("stops a running upload and discards its draft", async () => {
    const api = fakeUploadServer();
    installFakeS3({ hold: true });
    const { user } = await renderDialog();

    await choose(clip());
    await user.click(screen.getByRole("button", { name: "Upload" }));
    await user.click(await screen.findByRole("button", { name: "Cancel upload" }));

    expect(await screen.findByText("Upload cancelled")).toBeVisible();
    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${VIDEO}/permanent`)).toHaveLength(1);
    });
    expect(api.requestsTo("DELETE", `${VIDEO}/multipart/abort`)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Cancel upload" })).not.toBeInTheDocument();
  });

  test("sends the description, external ID and passthrough from More options", async () => {
    const api = fakeUploadServer();
    installFakeS3({ hold: true });
    const { user } = await renderDialog();

    await choose(clip());
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.type(await screen.findByLabelText("Description, optional"), "Quarterly numbers");
    await user.type(screen.getByLabelText("External ID, optional"), "rec_4821");
    await user.click(screen.getByRole("button", { name: "Upload" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/videos")).toHaveLength(1);
    });
    expect(api.requestsTo("POST", "/api/v1/videos")[0]?.body).toMatchObject({
      title: "Team sync.final",
      description: "Quarterly numbers",
      externalId: "rec_4821",
    });

    // Uploads run two at a time across the page: stop this one so it does not hold a slot.
    await user.click(await screen.findByRole("button", { name: "Cancel upload" }));
    await waitFor(() => {
      expect(api.requestsTo("DELETE", `${VIDEO}/permanent`)).toHaveLength(1);
    });
  });

  test("uploads several files at once, each named after its file, and hands them to the tray", async () => {
    const api = fakeUploadServer();
    installFakeS3({ hold: true });
    const onOpenChange = vi.fn();
    const { user } = await renderDialog("fld_marketing", onOpenChange);

    await choose(clip("Intro.mp4"), clip("Outro.mov"));
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Upload 2 videos" }));

    await waitFor(() => {
      expect(api.requestsTo("GET", `${VIDEO}/multipart/sign-part`)).toHaveLength(2);
    });
    expect(api.requestsTo("POST", "/api/v1/videos").map((request) => request.body)).toEqual([
      expect.objectContaining({ filename: "Intro.mp4", title: "Intro", folderId: "fld_marketing" }),
      expect.objectContaining({ filename: "Outro.mov", title: "Outro", folderId: "fld_marketing" }),
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test("imports a video from a link and offers to open it", async () => {
    const api = fakeUploadServer().on(
      "POST",
      "/api/v1/videos",
      reply({ status: "created", data: videoDetail({ id: "vid_new", title: "Keynote", status: "queued" }) }),
    );
    const { user } = await renderDialog();

    await user.click(await screen.findByRole("radio", { name: "From a URL" }));
    await user.type(screen.getByLabelText("Video URL"), "https://media.example.test/keynote.mp4");
    await user.type(screen.getByLabelText("Title"), "Keynote");
    await user.click(screen.getByRole("button", { name: "Import video" }));

    expect(await screen.findByText("Import started")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/videos").map((request) => request.body)).toEqual([
      { input: { url: "https://media.example.test/keynote.mp4" }, title: "Keynote", visibility: "private" },
    ]);
    expect(screen.getByRole("link", { name: "Open video" })).toHaveAttribute("href", "/videos/vid_new");
  });

  test("only imports http and https links", async () => {
    const api = fakeUploadServer();
    const { user } = await renderDialog();

    await user.click(await screen.findByRole("radio", { name: "From a URL" }));
    await user.type(screen.getByLabelText("Video URL"), "ftp://media.example.test/keynote.mp4");
    await user.click(screen.getByRole("button", { name: "Import video" }));

    expect(await screen.findByText("Use a link that starts with http:// or https://")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/videos")).toHaveLength(0);
  });

  test("keeps the link and shows why an import was refused", async () => {
    fakeUploadServer().on("POST", "/api/v1/videos", failure(400, "The link did not answer with a video"));
    const { user } = await renderDialog();

    await user.click(await screen.findByRole("radio", { name: "From a URL" }));
    await user.type(screen.getByLabelText("Video URL"), "https://media.example.test/page.html");
    await user.click(screen.getByRole("button", { name: "Import video" }));

    expect(await screen.findAllByText("The link did not answer with a video")).not.toHaveLength(0);
    expect(screen.getByLabelText("Video URL")).toHaveValue("https://media.example.test/page.html");
  });
});
