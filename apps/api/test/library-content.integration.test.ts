import { describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { call } from "./helpers/http";
import { insertLiveStream } from "./live/helpers";
import { useRecordedWebhooks } from "./helpers/webhook-events";

useTestApp();
useRecordedWebhooks();

interface VideoList {
  videos: { id: string; tags: string[]; metadata: Record<string, string> }[];
}

async function listIds(headers: { cookie: string }, query: string): Promise<string[]> {
  const response = await call("GET", `/videos?${query}`, { headers });
  expect(response.status).toBe(200);
  return ((await response.json()) as VideoList).videos.map((video) => video.id);
}

describe("finding videos", () => {
  it("matches titles, IDs, external IDs and tags, and tells recordings from uploads", async () => {
    const owner = await createSession();
    const titled = await insertVideo(owner.orgId, { title: "Pricing 100% explained" });
    const tagged = await insertVideo(owner.orgId, { tags: ["pricing"] });
    const linked = await insertVideo(owner.orgId, { externalId: "post_9" });
    const stream = await insertLiveStream(owner.orgId);
    await db.insert(liveSessions).values({ liveStreamId: stream.id, orgId: owner.orgId, recordingVideoId: linked.id });

    expect((await listIds(owner.headers, "q=pricing")).toSorted()).toEqual([titled.id, tagged.id].toSorted());
    // `%` is a character here, not a wildcard.
    expect(await listIds(owner.headers, "q=100%25")).toEqual([titled.id]);
    expect(await listIds(owner.headers, `q=${tagged.id}`)).toEqual([tagged.id]);
    expect(await listIds(owner.headers, "q=post_9")).toEqual([linked.id]);
    expect(await listIds(owner.headers, "type=live")).toEqual([linked.id]);
    expect((await listIds(owner.headers, "type=on-demand")).toSorted()).toEqual([titled.id, tagged.id].toSorted());
  });
});

describe("tags and custom metadata", () => {
  it("are set on a video, filtered on and counted", async () => {
    const owner = await createSession();
    const demo = await insertVideo(owner.orgId, { status: "ready" });
    const course = await insertVideo(owner.orgId, { status: "ready" });

    const patched = await call("PATCH", `/videos/${demo.id}`, {
      headers: owner.headers,
      body: { tags: ["Sales Demo", "q4"], metadata: { customer_id: "cus_42", tier: "gold" } },
    });
    expect(patched.status).toBe(200);
    await call("PATCH", `/videos/${course.id}`, {
      headers: owner.headers,
      body: { tags: ["q4"], metadata: { customer_id: "cus_7" } },
    });

    expect(await listIds(owner.headers, "tag=sales%20demo")).toEqual([demo.id]);
    expect((await listIds(owner.headers, "tag=q4")).toSorted()).toEqual([demo.id, course.id].toSorted());
    expect(await listIds(owner.headers, "tag=q4,sales%20demo")).toEqual([demo.id]);
    expect(await listIds(owner.headers, "metadata%5Bcustomer_id%5D=cus_7")).toEqual([course.id]);
    expect(await listIds(owner.headers, "metadata%5Bcustomer_id%5D=cus_42&metadata%5Btier%5D=gold")).toEqual([demo.id]);

    const detail = await call("GET", `/videos/${demo.id}`, { headers: owner.headers });
    expect(await detail.json()).toMatchObject({ tags: ["sales demo", "q4"], metadata: { tier: "gold" } });

    const tags = await call("GET", "/videos/tags", { headers: owner.headers });
    expect(await tags.json()).toEqual({
      tags: [
        { tag: "q4", count: 2 },
        { tag: "sales demo", count: 1 },
      ],
    });
  });

  it("refuses tags with commas and bad metadata keys", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId);
    const comma = await call("PATCH", `/videos/${video.id}`, { headers: owner.headers, body: { tags: ["a,b"] } });
    expect(comma.status).toBe(400);
    const badKey = await call("GET", "/videos?metadata%5Bbad%20key%5D=1", { headers: owner.headers });
    expect(badKey.status).toBe(400);
  });
});

describe("review and scheduled publishing", () => {
  it("makes members wait for approval when the organization requires review", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    await call("PATCH", "/organization/settings", { headers: owner.headers, body: { requireReview: true } });
    const { id } = await insertVideo(owner.orgId, { status: "ready", uploaderId: member.userId });

    const early = await call("PATCH", `/videos/${id}`, { headers: member.headers, body: { visibility: "public" } });
    expect(early.status).toBe(403);

    const requested = await call("POST", `/videos/${id}/review`, {
      headers: member.headers,
      body: { action: "request", comment: "Ready for a look" },
    });
    expect(await requested.json()).toMatchObject({ status: "pending" });
    const memberApproves = await call("POST", `/videos/${id}/review`, {
      headers: member.headers,
      body: { action: "approve" },
    });
    expect(memberApproves.status).toBe(403);
    await call("POST", `/videos/${id}/review`, { headers: owner.headers, body: { action: "approve" } });

    const published = await call("PATCH", `/videos/${id}`, { headers: member.headers, body: { visibility: "public" } });
    expect(published.status).toBe(200);
    const history = await call("GET", `/videos/${id}/review`, { headers: owner.headers });
    expect(((await history.json()) as { events: { action: string }[] }).events.map((event) => event.action)).toEqual([
      "requested",
      "approved",
    ]);
  });

  it("schedules a private video and refuses a schedule in the past", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const past = await call("PATCH", `/videos/${video.id}`, {
      headers: owner.headers,
      body: { scheduledAt: new Date(Date.now() - 60_000).toISOString() },
    });
    expect(past.status).toBe(400);
    const later = new Date(Date.now() + 3_600_000).toISOString();
    const scheduled = await call("PATCH", `/videos/${video.id}`, {
      headers: owner.headers,
      body: { scheduledAt: later },
    });
    expect(scheduled.status).toBe(200);
    expect(await listIds(owner.headers, "scheduled=true")).toEqual([video.id]);
  });
});
