import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { ARTIFACTS_DIRECTORY, CURRENT_TAG, REPO_ROOT, STACK_DIRECTORY, SYSTEM_ROOT, urls } from "./config.ts";
import { env } from "./env.ts";
import { run } from "./lib/process.ts";

const PROD_COMPOSE = "docker-compose.prod.yml";
const SYSTEM_OVERLAY = path.join(SYSTEM_ROOT, "compose", "system.yml");
/** Live on two ingest servers and two workers: the API and browser suites' stack only. */
const LIVE_SERVERS_OVERLAY = path.join(SYSTEM_ROOT, "compose", "live-servers.yml");
/** The caching proxy of the playback load job, in front of the API. */
export const CDN_OVERLAY = path.join(SYSTEM_ROOT, "compose", "cdn.yml");
/** The services built from source; the rest are pulled images. */
const BUILT_SERVICES = ["api", "app", "worker", "live-worker"];

const UP_TIMEOUT_SECONDS = 300;

export interface StackOptions {
  /** Compose project name: containers, networks and volumes are prefixed with it. */
  project: string;
  /** Checkout whose `docker-compose.prod.yml` (and Dockerfiles) the stack runs from. */
  checkout?: string;
  /** Layer the test-only overlay (fakes, Mailpit, private webhook URLs, live on) on top, and turn the `live` profile on. */
  withOverlay?: boolean;
  /** Image tag (`VIDCASTX_TAG`). */
  tag?: string;
  /** More compose files layered on top (e.g. `CDN_OVERLAY`). */
  overlays?: string[];
}

function secret(): string {
  return randomBytes(24).toString("hex");
}

/**
 * The settings file (`--env-file`) of a stack: the public addresses every stack shares and fresh secrets.
 * Mirrors `prod.env.example`; secrets stay in the git-ignored `.stack/` folder.
 */
function envFileContents(tag: string): string {
  const values: Record<string, string> = {
    APP_URL: urls.app,
    API_PUBLIC_URL: urls.api,
    S3_PUBLIC_ENDPOINT: urls.storage,
    APP_PORT: String(env.SYSTEM_APP_PORT),
    API_PORT: String(env.SYSTEM_API_PORT),
    MINIO_PORT: String(env.SYSTEM_MINIO_PORT),
    MINIO_CONSOLE_PORT: String(env.SYSTEM_MINIO_CONSOLE_PORT),
    SYSTEM_MAILPIT_PORT: String(env.SYSTEM_MAILPIT_PORT),
    SYSTEM_FAKES_PORT: String(env.SYSTEM_FAKES_PORT),
    SYSTEM_CDN_PORT: String(env.SYSTEM_CDN_PORT),
    POSTGRES_PASSWORD: secret(),
    REDIS_PASSWORD: secret(),
    MINIO_ROOT_PASSWORD: secret(),
    BETTER_AUTH_SECRET: secret(),
    JWT_SECRET: secret(),
    PLAYBACK_SIGNING_SECRET: secret(),
    TRANSCODER_SECRET: secret(),
    LIVE_READ_SECRET: secret(),
    SIMULCAST_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    // Live ingest on ports clear of a development MediaMTX, advertised to encoders as such.
    LIVE_RTMP_PORT: String(env.SYSTEM_RTMP_PORT),
    LIVE_RTMPS_PORT: String(env.SYSTEM_RTMPS_PORT),
    LIVE_SRT_PORT: String(env.SYSTEM_SRT_PORT),
    LIVE_RTMP_URL: urls.rtmp,
    LIVE_SRT_URL: urls.srt,
    // WebRTC (WHIP): the browser runs on this machine, so the media is advertised on localhost.
    LIVE_WEBRTC_PORT: String(env.SYSTEM_WEBRTC_PORT),
    LIVE_WEBRTC_UDP_PORT: String(env.SYSTEM_WEBRTC_UDP_PORT),
    LIVE_WEBRTC_URL: urls.webrtc,
    LIVE_WEBRTC_ADDITIONAL_HOSTS: "127.0.0.1",
    // The system overlay's second ingest server.
    SYSTEM_RTMP_B_PORT: String(env.SYSTEM_RTMP_B_PORT),
    SYSTEM_SRT_B_PORT: String(env.SYSTEM_SRT_B_PORT),
    SYSTEM_WEBRTC_B_PORT: String(env.SYSTEM_WEBRTC_B_PORT),
    SYSTEM_WEBRTC_B_UDP_PORT: String(env.SYSTEM_WEBRTC_B_UDP_PORT),
    VIDCASTX_TAG: tag,
  };
  return `${Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n")}\n`;
}

const ContainerStateSchema = z.object({ Service: z.string(), State: z.string(), ExitCode: z.number() });

/** One `docker compose` project built from `docker-compose.prod.yml`. */
export class Stack {
  readonly project: string;
  readonly checkout: string;
  readonly tag: string;
  private readonly withOverlay: boolean;
  private readonly overlays: string[];
  private readonly envFile: string;

  constructor(options: StackOptions) {
    this.project = options.project;
    this.checkout = options.checkout ?? REPO_ROOT;
    this.tag = options.tag ?? CURRENT_TAG;
    this.withOverlay = options.withOverlay ?? false;
    this.overlays = options.overlays ?? [];
    this.envFile = path.join(STACK_DIRECTORY, `${options.project}.env`);
  }

  /** The API/browser suites' stack: the current build plus the test overlay. */
  static system(): Stack {
    return new Stack({ project: "vidcastx-system", withOverlay: true, overlays: [LIVE_SERVERS_OVERLAY] });
  }

  private composeArgs(): string[] {
    const files = [
      path.join(this.checkout, PROD_COMPOSE),
      ...(this.withOverlay ? [SYSTEM_OVERLAY] : []),
      ...this.overlays,
    ];
    return [
      "compose",
      "--project-name",
      this.project,
      "--project-directory",
      this.checkout,
      "--env-file",
      this.envFile,
      ...files.flatMap((file) => ["-f", file]),
      // The live services (MediaMTX and the live worker) ship in a profile, off by default; the system stack runs them.
      ...(this.withOverlay ? ["--profile", "live"] : []),
    ];
  }

  /**
   * Runs `docker compose <args>` against this project. The tag is set in the environment too, because a
   * `VIDCASTX_TAG` already there (CI sets one) beats the settings file and would run every stack on the same images.
   */
  async compose(args: string[], options: { capture?: boolean } = {}): Promise<string> {
    return run("docker", [...this.composeArgs(), ...args], {
      cwd: this.checkout,
      capture: options.capture,
      env: { VIDCASTX_TAG: this.tag },
    });
  }

  /** Writes fresh settings. Keep them across a stop and start: the volumes were made with these secrets. */
  async writeSettings(): Promise<void> {
    await mkdir(STACK_DIRECTORY, { recursive: true });
    await writeFile(this.envFile, envFileContents(this.tag), { mode: 0o600 });
  }

  /** Changes some settings, keeping the rest (the secrets the volumes were made with). */
  async updateSettings(values: Record<string, string>): Promise<void> {
    const kept = (await readFile(this.envFile, "utf8"))
      .split("\n")
      .filter((line) => line !== "" && !Object.hasOwn(values, line.slice(0, line.indexOf("="))));
    const changed = Object.entries(values).map(([key, value]) => `${key}=${value}`);
    await writeFile(this.envFile, `${[...kept, ...changed].join("\n")}\n`, { mode: 0o600 });
  }

  /**
   * Recreates `service` alone (not its dependencies) with the current settings and images, and waits
   * until it is healthy.
   */
  async recreate(service: string): Promise<void> {
    await this.compose([
      "up",
      "--detach",
      "--no-build",
      "--no-deps",
      "--force-recreate",
      "--wait",
      "--wait-timeout",
      String(UP_TIMEOUT_SECONDS),
      service,
    ]);
  }

  /**
   * Builds this checkout's images under `tag`. An older checkout (the base of a load comparison,
   * the release an upgrade starts from) may not define every service yet, so only those it has.
   */
  async build(): Promise<void> {
    const defined = new Set(
      (await this.compose(["--profile", "live", "config", "--services"], { capture: true })).split("\n"),
    );
    const services = BUILT_SERVICES.filter((service) => defined.has(service));
    await this.compose(["--profile", "live", "build", ...services]);
  }

  /** Starts every service (without building) and waits until they are healthy. */
  async up(): Promise<void> {
    await this.compose(["up", "--detach", "--no-build", "--wait", "--wait-timeout", String(UP_TIMEOUT_SECONDS)]);
  }

  /** Stops and removes the containers, keeping the volumes (an upgrade starts the next version on them). */
  async stop(): Promise<void> {
    await this.compose(["down", "--remove-orphans"]);
  }

  /** Removes the containers and the volumes: the next start is a fresh install. */
  async destroy(): Promise<void> {
    await this.compose(["down", "--volumes", "--remove-orphans"]);
  }

  /** Saves every service's log to `artifacts/logs/<name>.log` and returns the path. */
  async saveLogs(name: string = this.project): Promise<string> {
    const directory = path.join(ARTIFACTS_DIRECTORY, "logs");
    await mkdir(directory, { recursive: true });
    const file = path.join(directory, `${name}.log`);
    const logs = await this.compose(["logs", "--no-color", "--timestamps"], { capture: true });
    await writeFile(file, logs);
    return file;
  }

  /** Exit code of a one-shot service's last run (`migrate`, `minio-init`). */
  async exitCode(service: string): Promise<number> {
    const output = await this.compose(["ps", "--all", "--format", "json", service], { capture: true });
    const states = output
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => ContainerStateSchema.parse(JSON.parse(line)));
    const state = states.find((candidate) => candidate.Service === service);
    if (!state) throw new Error(`${this.project}: no container for ${service}`);
    if (state.State !== "exited") throw new Error(`${this.project}: ${service} is ${state.State}, not finished`);
    return state.ExitCode;
  }

  /** How many migrations the database has recorded as applied. */
  async appliedMigrations(): Promise<number> {
    const output = await this.compose(
      [
        "exec",
        "-T",
        "postgres",
        "sh",
        "-c",
        'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from drizzle.__drizzle_migrations"',
      ],
      { capture: true },
    );
    return Number.parseInt(output.trim(), 10);
  }
}

const JournalSchema = z.object({ entries: z.array(z.object({ tag: z.string() })) });

/** Migrations in a checkout's journal: what its `migrate` step applies. */
export async function journalMigrations(checkout: string = REPO_ROOT): Promise<number> {
  const journal = await readFile(path.join(checkout, "packages/database/drizzle/meta/_journal.json"), "utf8");
  return JournalSchema.parse(JSON.parse(journal)).entries.length;
}
