import fs from "node:fs";
import path from "node:path";

import { uploadFile } from "@vidcastx/storage";

import { generateStoryboard, storyboardStoragePrefix, storyboardVttKey } from "./ffmpeg";

interface StoryboardTarget {
  orgId: string;
  videoId: string;
  inputPath: string;
  /** Scratch directory of the job; the storyboard works in a folder inside it. */
  jobWorkspace: string;
  durationSeconds: number;
}

/**
 * Render the storyboard and upload it under `storyboards/{orgId}/{videoId}/`:
 * the sheets first, then the VTT that points at them, so a recorded VTT key
 * never names a sheet that is not stored yet. Returns the VTT's key.
 */
export async function createStoryboard(target: StoryboardTarget): Promise<string> {
  const { orgId, videoId } = target;
  const rendered = await generateStoryboard(
    target.inputPath,
    path.join(target.jobWorkspace, "storyboard"),
    target.durationSeconds,
  );
  const prefix = storyboardStoragePrefix(orgId, videoId);
  for (const file of rendered.files) {
    await uploadFile(
      `${prefix}${file.name}`,
      fs.createReadStream(path.join(rendered.directory, file.name)),
      file.contentType,
    );
  }
  return storyboardVttKey(orgId, videoId);
}
