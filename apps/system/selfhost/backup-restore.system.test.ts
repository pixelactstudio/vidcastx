/**
 * Backups (OPS-19): the `backup` profile's jobs dump the database and copy the bucket of a stack with a ready
 * video; the stack is then destroyed with its volumes and restored from those files alone, the way the backups
 * guide says. The video must still play and its owner must still sign in.
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant, Video } from "../src/lib/api-client.ts";
import { STACK_DIRECTORY, urls } from "../src/config.ts";
import { newTenant, signIn } from "../src/lib/api-client.ts";
import { firstUri, parseJson } from "../src/lib/http.ts";
import { Stack } from "../src/stack.ts";

const stack = new Stack({ project: "vidcastx-backup" });
const backups = path.join(STACK_DIRECTORY, "vidcastx-backup-files");
let tenant: Tenant;
let video: Video & { playbackId: string };

/** Runs one of the backup profile's jobs once, against the running stack, with `args` as its command. */
async function runBackupJob(service: "backup-db" | "backup-bucket", args: string[]): Promise<void> {
  await stack.compose(["--profile", "backup", "run", "--rm", "--no-deps", service, ...args]);
}

beforeAll(async () => {
  await stack.writeSettings();
  await stack.updateSettings({ BACKUP_DIRECTORY: backups });
  await stack.destroy();
  await stack.up();
});

afterAll(async () => {
  await stack.saveLogs("selfhost-backup-restore");
  await stack.destroy();
});

describe("a backup restored onto empty volumes", () => {
  it("backs up a stack with a ready video", async () => {
    tenant = await newTenant("backup");
    video = await tenant.api.uploadReadyVideo({ title: "Made before the backup" });

    await runBackupJob("backup-db", ["once"]);
    await runBackupJob("backup-bucket", ["once"]);
    expect((await readdir(path.join(backups, "db"))).filter((file) => file.endsWith(".dump"))).toHaveLength(1);
  });

  it("restores the database and the bucket after the volumes are gone", async () => {
    await stack.destroy();

    // The empty database and bucket, with the bucket user: Postgres, MinIO and minio-init only.
    await stack.compose(["up", "--detach", "--no-build", "--wait", "postgres", "minio"]);
    await stack.compose(["run", "--rm", "--no-deps", "minio-init"]);
    const [dump] = (await readdir(path.join(backups, "db"))).filter((file) => file.endsWith(".dump"));
    expect(dump).toBeDefined();
    await runBackupJob("backup-db", ["restore", `/backups/db/${dump ?? ""}`]);
    await runBackupJob("backup-bucket", ["restore"]);

    await stack.up();
  });

  it("plays the video made before the backup", async () => {
    expect((await tenant.api.getVideo(video.id)).status).toBe("ready");
    const metadata = await parseJson(
      await fetch(`${urls.api}/api/v1/playback/${video.playbackId}`),
      z.object({ status: z.literal("ready"), playbackUrl: z.string() }),
      "playback metadata",
    );
    const master = await (await fetch(metadata.playbackUrl)).text();
    const renditionUrl = new URL(firstUri(master), metadata.playbackUrl);
    const segment = await fetch(new URL(firstUri(await (await fetch(renditionUrl)).text()), renditionUrl));
    expect(segment.status).toBe(200);
  });

  it("keeps the account: its owner signs in again", async () => {
    const session = await signIn(tenant.email, tenant.password);
    expect(session.cookie).not.toBe("");
  });
});
