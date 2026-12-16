import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { InsufficientStorageError } from "./failure";
import { assertScratchSpace, requiredScratchBytes, sweepScratch, WORKSPACE_PREFIX, workspaceJobId } from "./scratch";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "scratch-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("workspaceJobId", () => {
  it("reads the job id out of a workspace name and ignores anything else", () => {
    expect(workspaceJobId(`${WORKSPACE_PREFIX}42`)).toBe("42");
    expect(workspaceJobId(WORKSPACE_PREFIX)).toBeUndefined();
    expect(workspaceJobId("vidcastx-media-abc")).toBeUndefined();
  });
});

describe("sweepScratch (TX-15)", () => {
  it("removes the workspaces of jobs that are not running, and nothing else", async () => {
    await mkdir(path.join(root, `${WORKSPACE_PREFIX}dead`, "output_hls"), { recursive: true });
    await writeFile(path.join(root, `${WORKSPACE_PREFIX}dead`, "source-video.mp4"), "x");
    await mkdir(path.join(root, `${WORKSPACE_PREFIX}live`));
    await mkdir(path.join(root, "unrelated"));
    await writeFile(path.join(root, `${WORKSPACE_PREFIX}file`), "not a directory");

    const removed = await sweepScratch(root, (jobId) => Promise.resolve(jobId === "live"));

    expect(removed).toEqual([`${WORKSPACE_PREFIX}dead`]);
    expect((await readdir(root)).toSorted()).toEqual(
      [`${WORKSPACE_PREFIX}file`, `${WORKSPACE_PREFIX}live`, "unrelated"].toSorted(),
    );
  });
});

describe("scratch space (TX-16)", () => {
  it("needs two and a half times the source, plus the margin", () => {
    expect(requiredScratchBytes(1000, 500)).toBe(3000);
  });

  it("passes when there is room and throws InsufficientStorageError when there is not", async () => {
    await expect(assertScratchSpace(root, 1, 0)).resolves.toBeUndefined();
    await expect(assertScratchSpace(root, Number.MAX_SAFE_INTEGER / 4, 0)).rejects.toBeInstanceOf(
      InsufficientStorageError,
    );
  });
});
