import { app } from "@server/app";
import { describe, expect, it } from "vitest";

import { joinOrganizationsByDomain } from "@vidcastx/auth";
import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationDomains } from "@vidcastx/database/schema/access-schema";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";
import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession, createSessionWithoutOrg } from "./helpers/auth";

useTestApp();

const OPERATOR = "operator@test.vidcastx.dev";

/** The status of a raw request, for routes whose body types do not matter to the test. */
async function statusOf(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  const response = await app.handle(
    new Request(`http://localhost/api/v1${path}`, {
      method,
      headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return response.status;
}

/** An error response's text, to match its message. */
function message(error: { value: unknown } | null): string {
  return JSON.stringify(error?.value ?? null);
}

async function apiKeyFor(headers: Record<string, string>): Promise<Record<string, string>> {
  const { data } = await api.v1["api-keys"].post({ name: "Server" }, { headers });
  return { authorization: `Bearer ${data?.secret ?? ""}` };
}

describe("viewers (MKT-16)", () => {
  it("can list and open videos but change nothing", async () => {
    const owner = await createSession();
    const viewer = await createSession({ role: "viewer", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready" });

    expect((await api.v1.videos.get({ query: {}, headers: viewer.headers })).status).toBe(200);
    expect((await api.v1.videos({ id: video.id }).get({ headers: viewer.headers })).status).toBe(200);
    const edit = await api.v1.videos({ id: video.id }).patch({ title: "Nope" }, { headers: viewer.headers });
    expect(edit.status).toBe(403);
    expect(message(edit.error)).toMatch(/Viewers/);
    expect((await api.v1.folders.post({ name: "Nope" }, { headers: viewer.headers })).status).toBe(403);
  });
});

describe("folder access (MKT-16)", () => {
  it("limits a member to their folders, in lists, items and browsing", async () => {
    const owner = await createSession();
    const limited = await createSession({ role: "member", orgId: owner.orgId });
    const granted = await insertFolder(owner.orgId, { name: "Granted" });
    const inside = await insertFolder(owner.orgId, { name: "Inside", parentId: granted.id });
    const other = await insertFolder(owner.orgId, { name: "Other" });
    const seen = await insertVideo(owner.orgId, { folderId: inside.id, status: "ready" });
    const hidden = await insertVideo(owner.orgId, { folderId: other.id, status: "ready" });
    const atRoot = await insertVideo(owner.orgId, { status: "ready" });

    const set = await api.v1["folder-access"]({ userId: limited.userId }).put(
      { restricted: true, folderIds: [granted.id] },
      { headers: owner.headers },
    );
    expect(set.status).toBe(200);
    expect(set.data).toMatchObject({ restricted: true, folders: [{ id: granted.id, name: "Granted" }] });

    const list = await api.v1.videos.get({ query: {}, headers: limited.headers });
    expect(list.data?.videos.map((video) => video.id)).toEqual([seen.id]);
    expect((await api.v1.videos({ id: hidden.id }).get({ headers: limited.headers })).status).toBe(404);
    expect((await api.v1.videos({ id: atRoot.id }).get({ headers: limited.headers })).status).toBe(404);
    expect((await api.v1.folders({ id: other.id }).get({ headers: limited.headers })).status).toBe(404);

    const root = await api.v1.folders.browse.get({ query: {}, headers: limited.headers });
    expect(root.data?.folders.map((folder) => folder.id)).toEqual([granted.id]);
    expect(root.data?.videos).toEqual([]);

    // Every page of a video outside their folders is as absent as the video.
    for (const page of ["review", "playback-ids", "viewers", "share-links", "viewer-settings", "audio-tracks"]) {
      expect(await statusOf("GET", `/videos/${hidden.id}/${page}`, limited.headers), page).toBe(404);
      expect(await statusOf("GET", `/videos/${seen.id}/${page}`, limited.headers), page).toBe(200);
    }
    const analytics = await api.v1.organization.analytics.get({ query: {}, headers: limited.headers });
    expect(analytics.status).toBe(403);
    expect(analytics.error?.value).toMatchObject({ code: "full_library_required" });

    // Creating at the root, or a direct upload (not filed by folder), is refused.
    const atRootCreate = await api.v1.videos.post(
      { filename: "clip.mp4", title: "Root" },
      { headers: limited.headers },
    );
    expect(atRootCreate.status).toBe(400);
    expect(message(atRootCreate.error)).toMatch(/folders you have access to/);
    const inFolder = await api.v1.videos.post(
      { filename: "clip.mp4", folderId: inside.id },
      { headers: limited.headers },
    );
    expect(inFolder.status).toBe(200);
    expect(await statusOf("POST", "/uploads", limited.headers, { corsOrigin: "https://app.example.com" })).toBe(403);

    const access = await api.v1["folder-access"].get({ headers: owner.headers });
    expect(access.data?.members).toEqual([expect.objectContaining({ userId: limited.userId, restricted: true })]);
    expect(access.data?.folders.length).toBeGreaterThan(0);

    const lifted = await api.v1["folder-access"]({ userId: limited.userId }).put(
      { restricted: false, folderIds: [] },
      { headers: owner.headers },
    );
    expect(lifted.data).toMatchObject({ restricted: false, folders: [] });
    expect((await api.v1.videos({ id: hidden.id }).get({ headers: limited.headers })).status).toBe(200);
  });

  it("cannot limit an admin, or use another organization's folder", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const memberSession = await createSession({ role: "member", orgId: owner.orgId });
    const foreign = await insertFolder(await createOrganization());

    const onAdmin = await api.v1["folder-access"]({ userId: admin.userId }).put(
      { restricted: true, folderIds: [] },
      { headers: owner.headers },
    );
    expect(onAdmin.status).toBe(404);
    const foreignFolder = await api.v1["folder-access"]({ userId: memberSession.userId }).put(
      { restricted: true, folderIds: [foreign.id] },
      { headers: owner.headers },
    );
    expect(foreignFolder.status).toBe(400);
  });
});

describe("the audit log (MKT-15)", () => {
  it("records who changed what, and lists, filters, pages and exports it", async () => {
    const owner = await createSession();
    const memberSession = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready", title: "Launch" });

    await api.v1["api-keys"].post({ name: "Deploy" }, { headers: owner.headers });
    await api.v1.videos({ id: video.id }).patch({ visibility: "public" }, { headers: owner.headers });
    await api.v1.videos({ id: video.id }).delete(undefined, { headers: owner.headers });
    expect((await api.v1.webhooks.post({ url: "https://93.184.216.34/hook" }, { headers: owner.headers })).status).toBe(
      200,
    );

    const all = await api.v1["audit-events"].get({ query: {}, headers: owner.headers });
    expect(all.status).toBe(200);
    const events = all.data?.events ?? [];
    expect(events.map((event) => event.action)).toEqual(
      expect.arrayContaining(["api_key.created", "video.visibility_changed", "video.trashed", "webhook.created"]),
    );
    const visibility = events.find((event) => event.action === "video.visibility_changed");
    expect(visibility).toMatchObject({
      actorType: "user",
      actorUserId: owner.userId,
      targetType: "video",
      targetId: video.id,
      targetLabel: "Launch",
      details: { from: "private", to: "public" },
    });
    expect(visibility).not.toHaveProperty("orgId");

    const filtered = await api.v1["audit-events"].get({ query: { targetType: "video" }, headers: owner.headers });
    expect(filtered.data?.events.every((event) => event.targetType === "video")).toBe(true);

    const first = await api.v1["audit-events"].get({ query: { limit: 2 }, headers: owner.headers });
    expect(first.data?.events).toHaveLength(2);
    const cursor = first.data?.nextCursor ?? "";
    const second = await api.v1["audit-events"].get({ query: { limit: 2, cursor }, headers: owner.headers });
    expect(second.data?.events[0]?.id).not.toBe(first.data?.events[1]?.id);
    expect((await api.v1["audit-events"].get({ query: { cursor: "bogus" }, headers: owner.headers })).status).toBe(400);

    const csv = await api.v1["audit-events"].export.get({ query: {}, headers: owner.headers });
    expect(csv.status).toBe(200);
    expect(csv.response.headers.get("content-type")).toContain("text/csv");
    const text = typeof csv.data === "string" ? csv.data : "";
    expect(text.split("\r\n")[0]).toBe("time,actor_type,actor,action,target_type,target_id,target,details,ip_address");
    expect(text).toContain("api_key.created");

    expect((await api.v1["audit-events"].get({ query: {}, headers: memberSession.headers })).status).toBe(403);
  });

  it("names the folders its details mention, never another organization's", async () => {
    const owner = await createSession();
    const folder = await insertFolder(owner.orgId, { name: "Launch" });
    const foreign = await insertFolder(await createOrganization(), { name: "Secret" });
    const video = await insertVideo(owner.orgId);
    await api.v1.videos({ id: video.id }).patch({ folderId: folder.id }, { headers: owner.headers });
    await db.insert(auditEvents).values({
      orgId: owner.orgId,
      actorType: "system",
      actorLabel: "Vidcastx",
      action: "video.moved",
      targetType: "video",
      details: { from: foreign.id, to: null },
    });

    const { data } = await api.v1["audit-events"].get({ query: {}, headers: owner.headers });
    expect(data?.names).toEqual({ [folder.id]: "Launch" });
  });

  it("keeps each organization's log to itself", async () => {
    const owner = await createSession();
    const other = await createSession();
    await api.v1["api-keys"].post({ name: "Theirs" }, { headers: other.headers });

    const mine = await api.v1["audit-events"].get({ query: {}, headers: owner.headers });
    expect(mine.data?.events).toEqual([]);
  });
});

describe("two-factor requirement (DATA-09)", () => {
  it("can only be turned on by someone who uses two-factor, then blocks members without it", async () => {
    const owner = await createSession();
    const memberSession = await createSession({ role: "member", orgId: owner.orgId });
    const settings = api.v1.organization.settings;

    expect((await settings.patch({ requireTwoFactor: true }, { headers: owner.headers })).status).toBe(400);

    await db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, owner.userId));
    const turnedOn = await settings.patch({ requireTwoFactor: true }, { headers: owner.headers });
    expect(turnedOn.status).toBe(200);
    expect(turnedOn.data?.requireTwoFactor).toBe(true);

    const blocked = await api.v1.videos.get({ query: {}, headers: memberSession.headers });
    expect(blocked.status).toBe(403);
    expect(message(blocked.error)).toMatch(/two-factor/);

    const me = await api.v1.me.get({ headers: memberSession.headers });
    expect(me.data?.blocked).toBe("two_factor_required");
  });
});

describe("sub-organizations (MKT-21)", () => {
  it("lets a parent's owner create a child, and the parent's owners act in it as admins", async () => {
    const owner = await createSession();
    const children = api.v1.organization.children;
    const created = await children.post({ name: "Client A", slug: "client-a" }, { headers: owner.headers });
    expect(created.status).toBe(200);
    const childId = created.data?.id ?? "";
    expect(created.data).toMatchObject({ name: "Client A", slug: "client-a", memberCount: 1 });

    const list = await children.get({ headers: owner.headers });
    expect(list.data?.organizations.map((org) => org.id)).toEqual([childId]);
    expect(list.data?.organizations[0]?.storageBytes).toBeNull();

    // The newest measurement counts.
    await db.insert(organizationUsageDaily).values([
      { orgId: childId, day: "2026-12-01", storageBytes: 10 },
      { orgId: childId, day: "2026-12-02", storageBytes: 25 },
    ]);
    const measured = await children.get({ headers: owner.headers });
    expect(measured.data?.organizations[0]?.storageBytes).toBe(25);

    // Another owner of the parent, not a member of the child, opens it through the parent.
    const coOwner = await createSession({ role: "owner", orgId: owner.orgId });
    const listed = await api.v1.me.get({ headers: coOwner.headers });
    expect(listed.data?.organizations.map((org) => org.id)).toEqual(expect.arrayContaining([childId]));
    const switched = await api.v1.me["active-organization"].put(
      { organizationId: childId },
      { headers: coOwner.headers },
    );
    expect(switched.status).toBe(200);
    expect(switched.data?.organization).toMatchObject({ id: childId, role: "admin", viaParent: true });
    expect((await api.v1.videos.get({ query: {}, headers: coOwner.headers })).status).toBe(200);

    // A child has no children of its own, and slugs are unique.
    expect((await children.post({ name: "Nested", slug: "nested" }, { headers: coOwner.headers })).status).toBe(400);
    expect((await children.post({ name: "Dup", slug: "client-a" }, { headers: owner.headers })).status).toBe(409);
  });

  it("lets the parent's API key reach a child with the organization header, and no other organization", async () => {
    const owner = await createSession();
    const key = await apiKeyFor(owner.headers);
    const created = await api.v1.organization.children.post({ name: "Client B", slug: "client-b" }, { headers: key });
    expect(created.status).toBe(200);
    expect(created.data?.memberCount).toBe(0);
    const childId = created.data?.id ?? "";
    const video = await insertVideo(childId, { status: "ready" });

    const inChild = await api.v1
      .videos({ id: video.id })
      .get({ headers: { ...key, "vidcastx-organization": childId } });
    expect(inChild.status).toBe(200);
    expect((await api.v1.videos({ id: video.id }).get({ headers: key })).status).toBe(404);

    const stranger = await createOrganization("Stranger");
    expect(await statusOf("GET", "/videos", { ...key, "vidcastx-organization": stranger })).toBe(403);
  });

  it("refuses to open an organization the person has no way into", async () => {
    const owner = await createSession();
    const stranger = await createOrganization("Stranger");
    const refused = await api.v1.me["active-organization"].put(
      { organizationId: stranger },
      { headers: owner.headers },
    );
    expect(refused.status).toBe(403);
  });
});

describe("email domains and auto-join (CFGP-12)", () => {
  it("adds a domain with a TXT record, refuses an unproven one and joins verified addresses once verified", async () => {
    const owner = await createSession();
    const domains = api.v1.organization.domains;
    const added = await domains.post(
      { domain: "@Vidcastx-Test.invalid", autoJoinRole: "viewer" },
      { headers: owner.headers },
    );
    expect(added.status).toBe(200);
    expect(added.data).toMatchObject({ domain: "vidcastx-test.invalid", verified: false, autoJoinRole: "viewer" });
    expect(added.data?.verificationRecord.value).toMatch(/^vidcastx-verification=[0-9a-f]{32}$/);
    const domainId = added.data?.id ?? "";

    expect((await domains({ id: domainId }).verify.post(undefined, { headers: owner.headers })).status).toBe(400);

    const [person] = await db
      .insert(user)
      .values({
        id: "usr_autojoin",
        name: "New Person",
        email: "new.person@vidcastx-test.invalid",
        emailVerified: true,
      })
      .returning({ id: user.id, email: user.email, emailVerified: user.emailVerified });
    if (!person) throw new Error("user was not created");
    expect(await joinOrganizationsByDomain(person)).toEqual([]);

    await db.update(organizationDomains).set({ verifiedAt: new Date() }).where(eq(organizationDomains.id, domainId));
    expect(await joinOrganizationsByDomain(person)).toEqual([owner.orgId]);
    const [joined] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, person.id), eq(member.organizationId, owner.orgId)));
    expect(joined?.role).toBe("viewer");

    const [event] = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(and(eq(auditEvents.orgId, owner.orgId), eq(auditEvents.action, "member.auto_joined")));
    expect(event).toBeDefined();
  });

  it("does not auto-join an unverified address", async () => {
    const owner = await createSession();
    await db.insert(organizationDomains).values({
      orgId: owner.orgId,
      domain: "unverified-test.invalid",
      verificationToken: "token",
      verifiedAt: new Date(),
    });
    const person = { id: owner.userId, email: "x@unverified-test.invalid", emailVerified: false };
    expect(await joinOrganizationsByDomain(person)).toEqual([]);
  });
});

describe("instance administration (DATA-20)", () => {
  it("is refused to everyone INSTANCE_ADMIN_EMAILS does not name", async () => {
    const owner = await createSession();
    expect((await api.v1.admin.users.get({ query: {}, headers: owner.headers })).status).toBe(403);
    expect((await api.v1.admin.users.get({ query: {} })).status).toBe(401);
  });

  it("lists users and organizations, suspends and lifts them", async () => {
    const operator = await createSessionWithoutOrg(OPERATOR);
    const owner = await createSession();
    await insertVideo(owner.orgId, { status: "ready" });
    const admin = api.v1.admin;

    const users = await admin.users.get({ query: {}, headers: operator.headers });
    expect(users.status).toBe(200);
    expect(users.data?.users).toEqual(
      expect.arrayContaining([expect.objectContaining({ email: OPERATOR, instanceAdmin: true })]),
    );

    const orgs = await admin.organizations.get({ query: {}, headers: operator.headers });
    expect(orgs.data?.organizations).toEqual([
      expect.objectContaining({ id: owner.orgId, memberCount: 1, videoCount: 1, suspended: false }),
    ]);

    // A suspended organization cannot be used, and says why.
    const org = admin.organizations({ id: owner.orgId });
    expect((await org.suspend.post({ reason: "Abuse" }, { headers: operator.headers })).status).toBe(200);
    const blocked = await api.v1.videos.get({ query: {}, headers: owner.headers });
    expect(blocked.status).toBe(403);
    expect(message(blocked.error)).toMatch(/suspended/);
    await org.unsuspend.post(undefined, { headers: operator.headers });
    expect((await api.v1.videos.get({ query: {}, headers: owner.headers })).status).toBe(200);

    // A suspended account's sessions end; an administrator cannot suspend themself.
    expect((await admin.users({ id: owner.userId }).ban.post({}, { headers: operator.headers })).status).toBe(200);
    expect((await api.v1.videos.get({ query: {}, headers: owner.headers })).status).toBe(401);
    expect((await admin.users({ id: operator.userId }).ban.post({}, { headers: operator.headers })).status).toBe(400);

    const [suspended] = await db
      .select({ actorType: auditEvents.actorType })
      .from(auditEvents)
      .where(and(eq(auditEvents.orgId, owner.orgId), eq(auditEvents.action, "organization.suspended")));
    expect(suspended?.actorType).toBe("instance_admin");
  });

  it("refuses to delete the only owner of an organization, and deletes organizations", async () => {
    const operator = await createSessionWithoutOrg(OPERATOR);
    const owner = await createSession();
    const admin = api.v1.admin;

    expect((await admin.users({ id: owner.userId }).delete(undefined, { headers: operator.headers })).status).toBe(409);
    const removed = await admin.organizations({ id: owner.orgId }).delete(undefined, { headers: operator.headers });
    expect(removed.status).toBe(200);
    const [org] = await db
      .select({ deletedAt: organization.deletedAt })
      .from(organization)
      .where(eq(organization.id, owner.orgId));
    expect(org?.deletedAt).not.toBeNull();
    expect((await admin.users({ id: owner.userId }).delete(undefined, { headers: operator.headers })).status).toBe(200);
  });

  it("verifies a domain without DNS, once per server", async () => {
    const operator = await createSessionWithoutOrg(OPERATOR);
    const first = await createSession();
    const second = await createSession();
    const body = { domain: "shared-test.invalid" };
    const a = await api.v1.organization.domains.post(body, { headers: first.headers });
    const b = await api.v1.organization.domains.post(body, { headers: second.headers });

    const verified = await api.v1.admin
      .organizations({ id: first.orgId })
      .domains({ domainId: a.data?.id ?? "" })
      .verify.post(undefined, { headers: operator.headers });
    expect(verified.data?.verified).toBe(true);
    const taken = await api.v1.admin
      .organizations({ id: second.orgId })
      .domains({ domainId: b.data?.id ?? "" })
      .verify.post(undefined, { headers: operator.headers });
    expect(taken.status).toBe(409);
    expect((await api.v1.organization.domains.post(body, { headers: second.headers })).status).toBe(409);
  });
});

describe("GET /v1/me", () => {
  it("describes the person, their role and folder limit", async () => {
    const owner = await createSession();
    const viewer = await createSession({ role: "viewer", orgId: owner.orgId });
    const me = await api.v1.me.get({ headers: viewer.headers });
    expect(me.status).toBe(200);
    expect(me.data).toMatchObject({
      user: { id: viewer.userId, twoFactorEnabled: false, instanceAdmin: false },
      organization: { id: owner.orgId, role: "viewer", viaParent: false, folderLimited: false },
      blocked: null,
    });
  });

  it("works without an active organization", async () => {
    const person = await createSessionWithoutOrg();
    const me = await api.v1.me.get({ headers: person.headers });
    expect(me.data).toMatchObject({ organization: null, blocked: "no_active_org", organizations: [] });
  });
});
