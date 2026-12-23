import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

/** How long a download's hidden frame stays, so the browser has started the file. */
const FRAME_LIFETIME_MS = 60_000;

/** The link to a video's MP4, signed when it needs a token; `null` when it has no ready download. */
async function downloadLink(videoId: string): Promise<string | null> {
  const video = unwrap(await api.api.v1.videos({ id: videoId }).get());
  const ready = video.staticRenditions.filter((rendition) => rendition.status === "ready" && rendition.url);
  const url = (ready.find((rendition) => rendition.name === "highest.mp4") ?? ready[0])?.url;
  if (!url) return null;
  if (video.playbackPolicy !== "signed") return url;
  const { token } = unwrap(await api.api.v1.videos({ id: videoId })["playback-token"].post({}));
  const link = new URL(url);
  link.searchParams.set("token", token);
  return link.toString();
}

/** Starts a download without leaving the page. The API answers with an attachment, so a frame never shows it. */
function startDownload(url: string): void {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = url;
  document.body.append(frame);
  setTimeout(() => {
    frame.remove();
  }, FRAME_LIFETIME_MS);
}

/** Downloads the MP4 of each video that has one. */
export function useDownloadVideos() {
  return useMutation({
    mutationFn: async (videoIds: readonly string[]) => {
      let started = 0;
      for (const videoId of videoIds) {
        const url = await downloadLink(videoId);
        if (!url) continue;
        startDownload(url);
        started += 1;
      }
      return { started, missing: videoIds.length - started };
    },
    onSuccess: ({ started, missing }) => {
      if (started > 0) toast.success(started === 1 ? "Download started" : `${String(started)} downloads started`);
      if (missing > 0) {
        toast.warning(
          `${String(missing)} ${missing === 1 ? "video has" : "videos have"} no MP4 to download. Turn downloads on in the video's settings.`,
        );
      }
    },
    onError: (error) => {
      console.error("could not download the videos", error);
      toast.error(errorMessage(error, "Could not download the videos"), { duration: Infinity });
    },
  });
}
