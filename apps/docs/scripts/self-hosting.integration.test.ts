/**
 * The self-hosting files (compose files, example settings, README) do what the self-hosting docs say. They read
 * the committed files from disk; the shell snippets of the install guide run against a throwaway git repository.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

describe("the install guide's first step", () => {
  let checkout = "";

  beforeEach(async () => {
    checkout = await mkdtemp(path.join(tmpdir(), "vidcastx-install-"));
    await run("git", ["init", "--quiet", "--initial-branch=dev"], { cwd: checkout });
    await run(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "first",
      ],
      { cwd: checkout },
    );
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

  /** Tags a commit of its own, off `dev`, as a release branch would: each tag then names a different commit. */
  async function tag(name: string): Promise<void> {
    const { stdout } = await run(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "commit-tree",
        "HEAD^{tree}",
        "-p",
        "HEAD",
        "-m",
        name,
      ],
      { cwd: checkout },
    );
    await run("git", ["tag", name, stdout.trim()], { cwd: checkout });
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

interface ComposeService {
  image?: string;
  environment?: Record<string, string | null>;
  [key: string]: unknown;
}

interface ComposeProject {
  services: Record<string, ComposeService>;
}

/** Every profile of the compose files, so `config` shows every service. */
const PROFILES = ["live", "turn"];

function isComposeProject(value: unknown): value is ComposeProject {
  return (
    typeof value === "object" &&
    value !== null &&
    "services" in value &&
    typeof value.services === "object" &&
    value.services !== null
  );
}

/** An example settings file with every empty value filled in, then `overrides` applied. */
function filledSettings(example: string, overrides: Record<string, string>): string {
  const lines = example.split("\n").map((line) => {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match?.[1]) return line;
    const name = match[1];
    if (Object.hasOwn(overrides, name)) return `${name}=${overrides[name] ?? ""}`;
    return match[2] === "" ? `${name}=test-${name.toLowerCase()}` : line;
  });
  const missing = Object.entries(overrides)
    .filter(([name]) => !lines.some((line) => line.startsWith(`${name}=`)))
    .map(([name, value]) => `${name}=${value}`);
  return [...lines, ...missing].join("\n");
}

/**
 * The compose file as Compose resolves it (`docker compose config`), with the example settings filled in and every
 * profile on.
 */
async function composeConfig(
  composeFile: string | string[],
  example: string,
  overrides: Record<string, string> = {},
): Promise<ComposeProject> {
  const composeFiles = typeof composeFile === "string" ? [composeFile] : composeFile;
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-compose-"));
  try {
    const envFile = path.join(directory, "settings.env");
    await writeFile(envFile, filledSettings(await readRepositoryFile(example), overrides));
    // The variables in the test's own environment win over the settings file: CI sets none of these.
    const { stdout } = await run(
      "docker",
      [
        "compose",
        ...composeFiles.flatMap((file) => ["-f", file]),
        "--env-file",
        envFile,
        ...PROFILES.flatMap((profile) => ["--profile", profile]),
        "config",
        "--format",
        "json",
      ],
      { cwd: repository, maxBuffer: 16 * 1024 * 1024 },
    );
    const parsed: unknown = JSON.parse(stdout);
    assert.ok(isComposeProject(parsed), "compose config has no services");
    return parsed;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function service(project: ComposeProject, name: string): ComposeService {
  const found = project.services[name];
  assert.ok(found, `no service ${name}`);
  return found;
}

function environmentOf(project: ComposeProject, name: string): Record<string, string | null> {
  return service(project, name).environment ?? {};
}

const prodConfig = (overrides?: Record<string, string>) =>
  composeConfig("docker-compose.prod.yml", "prod.env.example", overrides);
const liveNodeConfig = (overrides?: Record<string, string>) =>
  composeConfig("docker-compose.live-node.yml", "live-node.env.example", overrides);

describe("an extra live node", () => {
  it("gives its live worker the speech-to-text settings, for live captions (KNOWN-07)", async () => {
    const settings = { AI_STT_BASE_URL: "https://stt.example.com/v1", AI_STT_API_KEY: "key", AI_STT_MODEL: "model" };
    const worker = environmentOf(await liveNodeConfig(settings), "live-worker");
    for (const [name, value] of Object.entries(settings)) assert.equal(worker[name], value, name);
  });
});

/** Seconds in a Compose duration (`75s`, `1m15s`, `1h`). */
function durationSeconds(duration: unknown): number {
  assert.equal(typeof duration, "string", "no duration");
  const text = String(duration);
  const units: Record<string, number> = { h: 3600, m: 60, s: 1 };
  let seconds = 0;
  for (const [, amount, unit] of text.matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s)/g)) {
    if (unit === "ms") continue;
    seconds += Number(amount) * (units[unit ?? "s"] ?? 0);
  }
  return seconds;
}

describe("stopping the services", () => {
  it("gives each one longer than its own drain before Docker kills it (OPS-07)", async () => {
    const project = await prodConfig();
    // The API drains its workers for 60 s; the transcoder for SHUTDOWN_GRACE_SECONDS (30); the live worker for
    // LIVE_SHUTDOWN_GRACE_SECONDS (10).
    assert.ok(durationSeconds(service(project, "api").stop_grace_period) > 60, "api");
    assert.ok(durationSeconds(service(project, "worker").stop_grace_period) > 30, "worker");
    assert.ok(durationSeconds(service(project, "live-worker").stop_grace_period) > 10, "live-worker");
    const node = await liveNodeConfig();
    assert.ok(durationSeconds(service(node, "live-worker").stop_grace_period) > 10, "live node's live-worker");
  });
});

/** A service's CPU weight: Docker's default is 1024. */
function cpuShares(definition: ComposeService): number {
  return Number(definition.cpu_shares ?? 1024);
}

describe("one machine running everything", () => {
  it("rotates every container's log (OPS-10)", async () => {
    for (const project of [await prodConfig(), await liveNodeConfig()]) {
      for (const [name, definition] of Object.entries(project.services)) {
        const logging = definition.logging;
        assert.ok(typeof logging === "object" && logging !== null, `${name} has no logging`);
        assert.equal("driver" in logging ? logging.driver : undefined, "json-file", name);
        const options = "options" in logging ? logging.options : undefined;
        assert.ok(typeof options === "object" && options !== null && "max-size" in options, `${name}: no max-size`);
      }
    }
  });

  it("lets the API and Postgres win the CPU over the transcoder, and caps it on request (OPS-10)", async () => {
    const project = await prodConfig({ WORKER_CPUS: "3", WORKER_MEMORY: "4g" });
    const worker = service(project, "worker");
    assert.ok(cpuShares(worker) < cpuShares(service(project, "api")));
    assert.ok(cpuShares(worker) < cpuShares(service(project, "postgres")));
    assert.equal(Number(worker.cpus), 3);
    assert.equal(Number(worker.mem_limit), 4 * 1024 ** 3);
  });
});

describe("the images", () => {
  it("pin every image that is not a Vidcastx release by digest, so `pull` never moves a data store (OPS-11)", async () => {
    const floating: string[] = [];
    for (const project of [await prodConfig(), await liveNodeConfig()]) {
      for (const [name, definition] of Object.entries(project.services)) {
        const image = definition.image ?? "";
        if (image.includes("/vidcastx-")) continue;
        if (!/@sha256:[a-f0-9]{64}$/.test(image)) floating.push(`${name}: ${image}`);
      }
    }
    assert.deepEqual(floating, []);
  });
});

describe("the accounts the services use", () => {
  it("are scoped: a bucket user and a database role, not the MinIO root or the Postgres owner (OPS-12)", async () => {
    const project = await prodConfig({ MINIO_ROOT_USER: "root-user", POSTGRES_USER: "owner" });
    for (const name of ["api", "worker", "live-worker"]) {
      const environment = environmentOf(project, name);
      assert.equal(environment.S3_ACCESS_KEY_ID, "vidcastx-app", name);
      assert.notEqual(environment.S3_SECRET_ACCESS_KEY, "test-minio_root_password", name);
    }
    assert.equal(new URL(environmentOf(project, "api").DATABASE_URL ?? "").username, "vidcastx_app");
    assert.equal(new URL(environmentOf(project, "migrate").DATABASE_URL ?? "").username, "owner");
    assert.equal(environmentOf(project, "minio-init").APP_USER, "vidcastx-app");
    assert.equal(environmentOf(project, "postgres-roles").APP_USER, "vidcastx_app");
  });
});

describe("a managed Postgres and Redis", () => {
  const managed = {
    MIGRATION_DATABASE_URL: "postgresql://owner:secret@db.example.internal:5432/vidcastx?sslmode=verify-full",
    DATABASE_URL: "postgresql://vidcastx_app:secret@db.example.internal:5432/vidcastx?sslmode=verify-full",
    REDIS_HOST: "redis.example.internal",
    REDIS_PORT: "6380",
  };

  it("take over from prod.env alone, without editing the compose file (OPS-18)", async () => {
    const project = await prodConfig(managed);
    assert.equal(environmentOf(project, "api").DATABASE_URL, managed.DATABASE_URL);
    assert.equal(environmentOf(project, "migrate").DATABASE_URL, managed.MIGRATION_DATABASE_URL);
    assert.equal(environmentOf(project, "postgres-roles").OWNER_URL, managed.MIGRATION_DATABASE_URL);
    for (const name of ["api", "worker", "live-worker"]) {
      assert.equal(environmentOf(project, name).REDIS_HOST, managed.REDIS_HOST, name);
      assert.equal(String(environmentOf(project, name).REDIS_PORT), managed.REDIS_PORT, name);
    }
  });

  it("start without the bundled containers with the override file (OPS-18)", async () => {
    const project = await composeConfig(
      ["docker-compose.prod.yml", "docker-compose.external-data.yml"],
      "prod.env.example",
      managed,
    );
    assert.equal(project.services.postgres, undefined);
    assert.equal(project.services.redis, undefined);
    for (const [name, definition] of Object.entries(project.services)) {
      const dependsOn = definition.depends_on;
      const dependencies = typeof dependsOn === "object" && dependsOn !== null ? Object.keys(dependsOn) : [];
      assert.ok(!dependencies.includes("postgres") && !dependencies.includes("redis"), `${name} waits for them`);
    }
  });
});

describe("the published images", () => {
  it("are scanned before they are tagged, and signed (OPS-21)", async () => {
    const release = await readRepositoryFile(".github/workflows/release-images.yml");
    const scan = release.indexOf("scripts/ci-scan-images.sh");
    const tagging = release.indexOf("docker buildx imagetools create");
    assert.ok(scan !== -1 && tagging !== -1 && scan < tagging, "the release scans each image before tagging it");
    assert.match(
      release,
      /SCAN_PLATFORM="linux\/\$\{directory##\*-\}"/,
      "each image is scanned as its own architecture",
    );
    assert.match(release, /cosign sign --yes "\$REPOSITORY@\$digest"/);
    assert.match(await readRepositoryFile(".github/workflows/ci.yml"), /scripts\/ci-scan-images\.sh/);
  });
});

describe("the README", () => {
  it("describes what ships: live streaming, the player, MCP and CDN delivery (OPS-22)", async () => {
    const readme = await readRepositoryFile("README.md");
    for (const feature of ["Live streaming", "@vidcastx/player", "MCP server", "CDN"]) {
      assert.ok(readme.includes(feature), `README does not mention ${feature}`);
    }
    assert.doesNotMatch(readme, /does not do: live streaming/);
    assert.doesNotMatch(await readRepositoryFile("IDEA.md"), /\*\*Live streaming\*\* \(RTMP ingest/);
  });
});

describe("the security policy and the security page", () => {
  it("name only settings that exist (OPS-23)", async () => {
    const reference = await readRepositoryFile("apps/docs/content/docs/self-hosting/configuration.mdx");
    const unknown: string[] = [];
    for (const file of [".github/SECURITY.md", "apps/docs/content/docs/self-hosting/security.mdx"]) {
      for (const [, name] of (await readRepositoryFile(file)).matchAll(/`([A-Z][A-Z0-9]*_[A-Z0-9_]+)`/g)) {
        if (name && !reference.includes(`\`${name}\``)) unknown.push(`${file}: ${name}`);
      }
    }
    assert.deepEqual(unknown, []);
  });
});

describe("the image licenses", () => {
  it("say GPL for the images that ship FFmpeg, and the notices name it (OPS-24)", async () => {
    const release = await readRepositoryFile(".github/workflows/release-images.yml");
    assert.match(release, /\$target == "worker" or \$target == "live-worker"\) then "MIT AND GPL-2\.0-or-later"/);
    for (const dockerfile of ["workers/transcoder/Dockerfile", "workers/live/Dockerfile"]) {
      assert.match(await readRepositoryFile(dockerfile), /install[^\n]*ffmpeg/, dockerfile);
    }
    const notices = await readRepositoryFile("THIRD_PARTY_NOTICES.md");
    assert.match(notices, /vidcastx-transcoder[^\n]*GPL-2\.0-or-later/);
    assert.match(notices, /vidcastx-live-worker[^\n]*GPL-2\.0-or-later/);
  });
});

describe("the build context", () => {
  it("leaves out the self-host settings, certificates and backups (OPS-25)", async () => {
    const ignored = new Set(
      (await readRepositoryFile(".dockerignore"))
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("#")),
    );
    for (const entry of ["prod.env", "live-node.env", "*.env", "mediamtx-certs", ".live-recordings", "backups"]) {
      assert.ok(ignored.has(entry), `.dockerignore lacks ${entry}`);
    }
  });
});

/** The `scripts` of a package.json. */
function scriptsOf(text: string): Record<string, string> {
  const parsed: unknown = JSON.parse(text);
  assert.ok(typeof parsed === "object" && parsed !== null && "scripts" in parsed);
  const { scripts } = parsed;
  assert.ok(typeof scripts === "object" && scripts !== null);
  return Object.fromEntries(Object.entries(scripts).map(([name, value]) => [name, String(value)]));
}

describe("the repository scripts", () => {
  it("have no db:push and run nothing on install (OPS-28)", async () => {
    for (const file of ["package.json", "apps/studio/package.json"]) {
      const scripts = scriptsOf(await readRepositoryFile(file));
      assert.equal(scripts["db:push"], undefined, file);
      assert.equal(scripts.postinstall, undefined, file);
    }
  });
});

describe("the nightly", () => {
  it("builds and smoke-tests the images on arm64 (OPS-29)", async () => {
    const nightly = await readRepositoryFile(".github/workflows/nightly.yml");
    const job = nightly.slice(nightly.indexOf("\n  arm64:"), nightly.indexOf("\n  system:"));
    assert.match(job, /runs-on: ubuntu-24\.04-arm/);
    assert.match(job, /scripts\/ci-smoke-images\.sh api app worker live-worker/);
    assert.match(nightly, /needs: \[[^\]]*\barm64\b[^\]]*\]/);
  });
});

describe("the bundled Postgres", () => {
  it("gets more than Docker's 64 MB of shared memory, and a tunable shared_buffers (OPS-30)", async () => {
    const postgres = service(await prodConfig({ POSTGRES_SHARED_BUFFERS: "1GB" }), "postgres");
    assert.ok(Number(postgres.shm_size) >= 256 * 1024 ** 2, `shm_size ${String(postgres.shm_size)}`);
    assert.deepEqual(postgres.command, ["postgres", "-c", "shared_buffers=1GB"]);
  });
});

const devConfig = (overrides?: Record<string, string>) =>
  composeConfig("docker-compose.yml", ".env.example", overrides);

/** The host addresses a service publishes its ports on. */
function hostAddresses(definition: ComposeService): string[] {
  const ports = definition.ports;
  assert.ok(Array.isArray(ports), "no ports");
  return ports.map((port: unknown) =>
    typeof port === "object" && port !== null && "host_ip" in port ? String(port.host_ip) : "0.0.0.0",
  );
}

describe("the development data stores", () => {
  it("listen on 127.0.0.1 only, and Redis asks for the password from .env (OPS-31)", async () => {
    const project = await devConfig({ REDIS_PASSWORD: "dev-secret" });
    for (const name of ["postgres", "redis", "minio", "mailpit"]) {
      assert.deepEqual([...new Set(hostAddresses(service(project, name)))], ["127.0.0.1"], name);
    }
    assert.match(JSON.stringify(service(project, "redis").command), /--requirepass[",\s]+dev-secret/);
  });
});

describe("the API's trusted origins", () => {
  it("default to APP_URL and pass through from the settings file (CFGP-21)", async () => {
    assert.equal(
      environmentOf(await prodConfig({ APP_URL: "https://video.example.com" }), "api").TRUSTED_ORIGINS,
      "https://video.example.com",
    );
    const origins = "https://video.example.com,https://portal.example.com";
    assert.equal(environmentOf(await prodConfig({ TRUSTED_ORIGINS: origins }), "api").TRUSTED_ORIGINS, origins);
  });
});
