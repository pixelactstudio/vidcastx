/**
 * The self-hosting files (compose files, example settings, README) do what the self-hosting docs say. They read
 * the committed files from disk; the shell snippets of the install guide run against a throwaway git repository.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, it } from "vitest";

const run = promisify(execFile);

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const selfHostingDocs = path.join(repository, "apps/docs/content/docs/self-hosting");

async function readRepositoryFile(file: string): Promise<string> {
  return readFile(path.join(repository, file), "utf8");
}

/** The first ```bash block after `heading` in a docs page. */
function bashBlockAfter(page: string, heading: string): string {
  const start = page.indexOf(heading);
  assert.ok(start !== -1, `no heading "${heading}"`);
  const block = /```bash[^\n]*\n([\s\S]*?)```/.exec(page.slice(start));
  assert.ok(block?.[1], `no bash block after "${heading}"`);
  return block[1];
}

const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

describe("the install guide's first step", () => {
  let checkout = "";

  beforeEach(async () => {
    checkout = await mkdtemp(path.join(tmpdir(), "vidcastx-install-"));
    const git = (...args: string[]) => run("git", args, { cwd: checkout, env: { ...process.env, ...GIT_IDENTITY } });
    await git("init", "--quiet", "--initial-branch=dev");
    await git("commit", "--quiet", "--allow-empty", "--message", "first");
  });

  afterEach(async () => {
    await rm(checkout, { recursive: true, force: true });
  });

  /** Runs the step's commands, minus the clone, in the throwaway checkout, and returns what HEAD points at. */
  async function getTheRelease(): Promise<string> {
    const page = await readFile(path.join(selfHostingDocs, "install.mdx"), "utf8");
    const commands = bashBlockAfter(page, "### Get the release")
      .split("\n")
      .filter((line) => !line.startsWith("git clone") && !line.startsWith("cd vidcastx"))
      .join("\n");
    await run("bash", ["-e", "-c", commands], { cwd: checkout });
    const described = await run("git", ["describe", "--tags", "--exact-match"], { cwd: checkout }).then(
      ({ stdout }) => stdout.trim(),
      () => "no tag",
    );
    return described;
  }

  async function tag(name: string): Promise<void> {
    await run("git", ["tag", name], { cwd: checkout });
  }

  it("works before the first release, when there is no tag", async () => {
    assert.equal(await getTheRelease(), "no tag");
  });

  it("skips pre-releases", async () => {
    await tag("v1.0.0-rc.1");
    assert.equal(await getTheRelease(), "no tag");
  });

  it("checks out the newest stable release", async () => {
    await tag("v1.0.0");
    await tag("v1.2.0");
    await tag("v1.3.0-rc.1");
    assert.equal(await getTheRelease(), "v1.2.0");
  });
});

describe("the README's self-hosting steps", () => {
  it("build the images from the checkout while no release is published", async () => {
    const { stdout } = await run("git", ["tag", "--list", "v[0-9]*"], { cwd: repository });
    const released = stdout.split("\n").some((line) => /^v\d+\.\d+\.\d+$/.test(line.trim()));
    if (released) return;
    const readme = await readRepositoryFile("README.md");
    const steps = readme.slice(readme.indexOf("## Self-host"));
    assert.match(steps, /VIDCASTX_TAG=local/);
    assert.match(steps, /up -d --build/);
  });
});

/** Every `APP_URL=` paired with the `API_PUBLIC_URL=` after it, comments included. */
function addressPairs(text: string): [string, string][] {
  const pairs: [string, string][] = [];
  let app: string | null = null;
  for (const match of text.matchAll(/\b(APP_URL|API_PUBLIC_URL)=["']?([^\s"'`]+)/g)) {
    const [, name, value] = match;
    if (name === "APP_URL") app = value ?? null;
    else if (app !== null && value !== undefined) {
      pairs.push([app, value]);
      app = null;
    }
  }
  return pairs;
}

describe("the example public addresses", () => {
  it("give the web app and the API one host name, or sign-in loops (KNOWN-01)", async () => {
    const files = [
      "prod.env.example",
      "docker-compose.prod.yml",
      "README.md",
      ...(await run("git", ["ls-files", "apps/docs/content/docs/self-hosting"], { cwd: repository })).stdout
        .split("\n")
        .filter((file) => file.endsWith(".mdx")),
    ];
    const mismatched: string[] = [];
    let checked = 0;
    for (const file of files) {
      for (const [app, api] of addressPairs(await readRepositoryFile(file))) {
        checked += 1;
        if (new URL(app).hostname !== new URL(api).hostname) mismatched.push(`${file}: ${app} and ${api}`);
      }
    }
    assert.ok(checked > 0, "found no example addresses");
    assert.deepEqual(mismatched, []);
  });
});
