import type { TranscodeJobData } from "@vidcastx/queue/types";
import { instanceAdminSettings } from "@server/auth/instance-admin";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { afterEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { useLiveEnabled } from "./live/helpers";

useTestApp();
useLiveEnabled();

async function emailOf(userId: string): Promise<string> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!row) throw new Error("no such user");
  return row.email;
}

/** A signed-in instance administrator (their organization is their own). */
async function createAdmin() {
  const session = await createSession();
  instanceAdminSettings.emails = new Set([await emailOf(session.userId)]);
  return session;
}

afterEach(() => {
  instanceAdminSettings.emails = new Set();
});

const adminLimits = (orgId: string) => api.v1.admin.organizations({ id: orgId }).limits;

describe("GET /api/v1/organization/limits", () => {
  it("shows any member the instance's limits when the organization has no overrides", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });

    const { data, status } = await api.v1.organization.limits.get({ headers: member.headers });
    expect(status).toBe(200);
    expect(data?.overrides).toEqual({
      maxConcurrentTranscodes: null,
      maxLiveStreams: null,
      liveDvrMaxSeconds: null,
      maxSimulcastTargets: null,
      maxUploadBytes: null,
      maxStorageBytes: null,
      maxEncodedMinutesPerMonth: null,
      maxLiveHoursPerMonth: null,
    });
    expect(data?.effective).toEqual(data?.instance);
  });
});

describe("/api/v1/admin/organizations/:orgId/limits", () => {
  it("lets an instance administrator raise another organization's limits and clear them again", async () => {
    const admin = await createAdmin();
    const customer = await createSession();

    const raised = await adminLimits(customer.orgId).patch(
      { maxConcurrentTranscodes: 6, maxSimulcastTargets: 8 },
      { headers: admin.headers },
    );
    expect(raised.status).toBe(200);
    expect(raised.data?.effective).toMatchObject({ maxConcurrentTranscodes: 6, maxSimulcastTargets: 8 });

    const seen = await api.v1.organization.limits.get({ headers: customer.headers });
    expect(seen.data?.overrides).toMatchObject({ maxConcurrentTranscodes: 6, maxSimulcastTargets: 8 });

    const cleared = await adminLimits(customer.orgId).patch(
      { maxConcurrentTranscodes: null },
      { headers: admin.headers },
    );
    expect(cleared.data?.overrides).toMatchObject({ maxConcurrentTranscodes: null, maxSimulcastTargets: 8 });
  });

  it("refuses organization owners who are not instance administrators", async () => {
    const owner = await createSession();
    const { status } = await adminLimits(owner.orgId).patch({ maxLiveStreams: 99 }, { headers: owner.headers });
    expect(status).toBe(403);
  });

  it("answers 404 for an unknown organization", async () => {
    const admin = await createAdmin();
    const { status } = await adminLimits("org_missing").get({ headers: admin.headers });
    expect(status).toBe(404);
  });
});

describe("limits in use", () => {
  it("dispatches as many transcodes as the organization's own limit allows", async () => {
    const session = await createSession();
    await db.insert(organizationLimits).values({ orgId: session.orgId, maxConcurrentTranscodes: 3 });
    const queued = await Promise.all(
      [40, 30, 20, 10].map((minutes) =>
        insertVideo(session.orgId, { status: "queued", createdAt: new Date(Date.now() - minutes * 60_000) }),
      ),
    );
    const jobs: TranscodeJobData[] = [];

    await dispatchQueuedVideos((job) => {
      jobs.push(job);
      return Promise.resolve();
    }, 1);

    expect(jobs).toHaveLength(3);
    const [last] = await db
      .select({ status: videos.status })
      .from(videos)
      .where(eq(videos.id, queued[3]?.id ?? ""));
    expect(last?.status).toBe("queued");
  });

  it("caps live streams and the DVR window at the organization's limits", async () => {
    const session = await createSession();
    await db.insert(organizationLimits).values({ orgId: session.orgId, maxLiveStreams: 1, liveDvrMaxSeconds: 60 });

    const tooLong = await api.v1["live-streams"].post(
      { name: "Long DVR", dvrWindowSeconds: 120 },
      { headers: session.headers },
    );
    expect(tooLong.status).toBe(400);

    const first = await api.v1["live-streams"].post({ name: "One" }, { headers: session.headers });
    expect(first.status).toBe(200);
    const second = await api.v1["live-streams"].post({ name: "Two" }, { headers: session.headers });
    expect(second.status).toBe(409);

    const limits = await api.v1["live-streams"].limits.get({ headers: session.headers });
    expect(limits.data).toMatchObject({ dvrMaxSeconds: 60, maxLiveStreams: 1 });
  });

  it("refuses a declared upload size over the organization's limit", async () => {
    const session = await createSession();
    await db.insert(organizationLimits).values({ orgId: session.orgId, maxUploadBytes: 1000 });
    const created = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    const videoId = created.data?.data.id ?? "";

    const { status } = await api.v1
      .videos({ id: videoId })
      .multipart.init.post({ contentType: "video/mp4", size: 5000 }, { headers: session.headers });
    expect(status).toBe(413);
  });
});
