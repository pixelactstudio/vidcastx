/**
 * An upgrade: the previous release (SYSTEM_PREVIOUS_REF, else the newest tag, else origin/main) runs
 * on fresh volumes and gets a ready video; then the current build starts on the same volumes. A release
 * tag that published its images (its compose file has VIDCASTX_REGISTRY) starts from those, pulled as a self-hoster would; any other
 * ref is built from its checkout. Its migrations must run and the video must still play.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant, Video } from "../src/lib/api-client.ts";
import type { Checkout } from "../src/previous-release.ts";
import { urls } from "../src/config.ts";
import { newTenant, signIn, signUp } from "../src/lib/api-client.ts";
import { firstUri, parseJson } from "../src/lib/http.ts";
import { checkOut, isSelfHostable, previousRef, publishedImageTag } from "../src/previous-release.ts";
import { journalMigrations, Stack } from "../src/stack.ts";

const PROJECT = "vidcastx-upgrade";
const ref = await previousRef();
const selfHostable = await isSelfHostable(ref);
const publishedTag = selfHostable ? await publishedImageTag(ref) : null;
if (!selfHostable) {
  console.warn(
    `upgrade suite skipped: ${ref} has no docker-compose.prod.yml, so it cannot be self-hosted. ` +
      "Set SYSTEM_PREVIOUS_REF to a release that can.",
  );
}

let checkout: Checkout | null = null;
let previous: Stack;
const current = new Stack({ project: PROJECT });
let tenant: Tenant;
let video: Video & { playbackId: string };

describe.skipIf(!selfHostable)(`upgrade from ${ref}${publishedTag ? " (published images)" : ""}`, () => {
  beforeAll(async () => {
    checkout = await checkOut(ref);
    previous = new Stack({ project: PROJECT, checkout: checkout.directory, tag: publishedTag ?? "previous" });
    await previous.writeSettings();
    // Published images are pulled by `up`, the way a self-hoster gets them; anything else is built here.
    if (!publishedTag) await previous.build();
    await previous.destroy();
    await previous.up();
  });

  afterAll(async () => {
    await current.saveLogs("selfhost-upgrade");
    await current.destroy();
    await checkout?.remove();
  });

  it("runs the previous release and transcodes a video on it", async () => {
    tenant = await newTenant("upgrade");
    video = await tenant.api.uploadReadyVideo({ title: "Made before the upgrade" });
  });

  it("starts the current build on the same volumes and applies its migrations", async () => {
    await previous.stop();
    await current.up();

    expect(await current.exitCode("migrate")).toBe(0);
    expect(await current.appliedMigrations()).toBe(await journalMigrations());
  });

  it("still plays the video made before the upgrade", async () => {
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

  it("keeps accounts: the user signs in again and new sign-ups work", async () => {
    const session = await signIn(tenant.email, tenant.password);
    expect(session.cookie).not.toBe("");
    await signUp("After Upgrade", `after-${tenant.email}`);
  });
});
