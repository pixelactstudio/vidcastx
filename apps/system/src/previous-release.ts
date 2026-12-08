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
