import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { REPO_ROOT } from "./config.ts";
import { env } from "./env.ts";
import { CommandError, run } from "./lib/process.ts";

async function git(args: string[]): Promise<string> {
  return (await run("git", args, { cwd: REPO_ROOT, capture: true })).trim();
}

/** The release to upgrade from: `SYSTEM_PREVIOUS_REF`, else the newest tag, else `origin/main`. */
export async function previousRef(): Promise<string> {
  if (env.SYSTEM_PREVIOUS_REF) return env.SYSTEM_PREVIOUS_REF;
  const newestTag = (await git(["tag", "--list", "--sort=-v:refname"])).split("\n")[0]?.trim();
  return newestTag || "origin/main";
}

/** Whether `ref` can be self-hosted at all: it ships `docker-compose.prod.yml`. */
export async function isSelfHostable(ref: string): Promise<boolean> {
  try {
    await git(["cat-file", "-e", `${ref}:docker-compose.prod.yml`]);
    return true;
  } catch (error) {
    if (error instanceof CommandError) return false;
    throw error;
  }
}

/** `v1.2.3` or `v1.2.3-rc.1`: what release-please tags. */
const RELEASE_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

/**
 * The tag of the images a release published (its version, without the `v`), or null when `ref` has none to pull:
 * it is not a release tag, or its compose file still builds the images locally.
 */
export async function publishedImageTag(ref: string): Promise<string | null> {
  const version = RELEASE_TAG.exec(ref)?.[1];
  if (!version) return null;
  try {
    await git(["rev-parse", "--verify", "--quiet", `refs/tags/${ref}`]);
    // Releases that publish images name them with VIDCASTX_REGISTRY; older ones only build.
    return (await git(["show", `${ref}:docker-compose.prod.yml`])).includes("VIDCASTX_REGISTRY") ? version : null;
  } catch (error) {
    if (error instanceof CommandError) {
      console.warn(`${ref} is not a release tag with a compose file to pull from: ${error.message}`);
      return null;
    }
    throw error;
  }
}

/** A detached checkout of `ref` in a temp folder, for building that release's images. */
export interface Checkout {
  directory: string;
  remove: () => Promise<void>;
}

export async function checkOut(ref: string): Promise<Checkout> {
  const parent = await mkdtemp(path.join(tmpdir(), "vidcastx-previous-"));
  const directory = path.join(parent, "checkout");
  await git(["worktree", "add", "--detach", directory, ref]);
  return {
    directory,
    remove: async () => {
      await git(["worktree", "remove", "--force", directory]);
      await rm(parent, { recursive: true, force: true });
    },
  };
}
