import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const INTERNAL_FOLDER_FIELDS = ["orgId", "createdById"];

async function firstBrowsed(headers: { cookie: string }) {
  return (await api.v1.folders.browse.get({ query: {}, headers })).data?.videos[0];
}

describe("folder responses", () => {
  it("keeps internal fields out of folder detail and browse", async () => {
    const session = await createSession();
    const parent = await insertFolder(session.orgId, { name: "Parent" });
    await insertFolder(session.orgId, { name: "Child", parentId: parent.id });
    await insertVideo(session.orgId, { folderId: parent.id });

    const { data: detail } = await api.v1.folders({ id: parent.id }).get({ headers: session.headers });
    for (const field of INTERNAL_FOLDER_FIELDS) expect(Object.keys(detail ?? {})).not.toContain(field);

    const { data: browse } = await api.v1.folders.browse.get({
      query: { parentId: parent.id },
      headers: session.headers,
    });
    expect(browse?.folders).toHaveLength(1);
    expect(browse?.videos).toHaveLength(1);
    for (const field of INTERNAL_FOLDER_FIELDS) {
      expect(Object.keys(browse?.folder ?? {})).not.toContain(field);
      expect(Object.keys(browse?.folders[0] ?? {})).not.toContain(field);
    }
    expect(Object.keys(browse?.videos[0] ?? {})).not.toContain("orgId");
  });
});

describe("folder counts", () => {
  it("counts the videos directly inside, and everything below", async () => {
    const session = await createSession();
    const top = await insertFolder(session.orgId, { name: "Top" });
    const middle = await insertFolder(session.orgId, { name: "Middle", parentId: top.id });
    const deep = await insertFolder(session.orgId, { name: "Deep", parentId: middle.id });
    await insertFolder(session.orgId, { name: "Empty" });
    const inTop = await insertVideo(session.orgId, { folderId: top.id, status: "ready" });
    await insertVideo(session.orgId, { folderId: deep.id });
    await insertVideo(session.orgId, { folderId: deep.id });
    await insertVideo(session.orgId, { folderId: deep.id, deletedAt: new Date() });
    // A new file on its way is part of the video it replaces.
    await insertVideo(session.orgId, { folderId: top.id, replacesVideoId: inTop.id });

    const { data } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });
    const counts = Object.fromEntries(
      (data?.folders ?? []).map((f) => [f.name, [f.videoCount, f.totalVideoCount, f.subfolderCount]]),
    );
    expect(counts).toEqual({ Top: [1, 3, 1], Empty: [0, 0, 0] });
  });

  it("says why a video in the folder failed and whether you may edit it", async () => {
    const owner = await createSession();
    const other = await createSession({ role: "member", orgId: owner.orgId });
    await insertVideo(owner.orgId, { status: "failed", errorReason: "input_too_long: /tmp/x" });

    expect(await firstBrowsed(owner.headers)).toMatchObject({
      failureCode: "input_too_long",
      failureReason: "The video is longer than this server accepts",
      progress: null,
      canEdit: true,
    });
    const seen = await firstBrowsed(other.headers);
    expect(seen).toMatchObject({ canEdit: false });
    for (const field of ["errorReason", "uploaderId", "transcodeInfo"]) expect(seen).not.toHaveProperty(field);
  });
});

const newFolder = {
  name: "Clips",
  visibility: "private" as const,
  color: "#112233",
  pinned: false,
  defaultVideoPrivate: true,
};

describe("folder errors", () => {
  it("creates a folder", async () => {
    const session = await createSession({ role: "member" });
    const { data, status } = await api.v1.folders.post(newFolder, { headers: session.headers });
    expect(status).toBe(200);
    expect(data?.name).toBe("Clips");
  });

  it("rejects a parent folder from another organization with a generic error", async () => {
    const session = await createSession();
    const other = await createSession();
    const foreign = await insertFolder(other.orgId);

    const { status, error } = await api.v1.folders.post(
      { ...newFolder, parentId: foreign.id },
      { headers: session.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual({ error: "Parent folder not found" });
  });

  it("rejects moving a folder into itself or its descendant", async () => {
    const session = await createSession();
    const parent = await insertFolder(session.orgId);
    const child = await insertFolder(session.orgId, { parentId: parent.id });

    const self = await api.v1.folders({ id: parent.id }).patch({ parentId: parent.id }, { headers: session.headers });
    expect(self.status).toBe(400);
    expect(self.error?.value).toEqual({ error: "Folder cannot be its own parent" });

    const loop = await api.v1.folders({ id: parent.id }).patch({ parentId: child.id }, { headers: session.headers });
    expect(loop.status).toBe(400);
    expect(loop.error?.value).toEqual({ error: "Cannot move folder into its own descendant" });
  });
});

describe("folder counts", () => {
  it("counts only the organization's own videos and subfolders", async () => {
    const session = await createSession();
    const other = await createSession();
    const folder = await insertFolder(session.orgId);
    await insertVideo(session.orgId, { folderId: folder.id });
    // A row from another tenant pointing at this folder (possible before folderId was validated).
    await insertVideo(other.orgId, { folderId: folder.id });
    await insertFolder(other.orgId, { parentId: folder.id });

    const { data } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });
    expect(data?.folders[0]?.videoCount).toBe(1);
    expect(data?.folders[0]?.subfolderCount).toBe(0);
  });
});

describe("browsing a large folder, page by page", () => {
  type Browse = NonNullable<Awaited<ReturnType<typeof api.v1.folders.browse.get>>["data"]>;
  type BrowseQuery = NonNullable<Parameters<typeof api.v1.folders.browse.get>[0]>["query"];

  /** Every page of the browse listing, following `nextCursor`. */
  async function allPages(headers: { cookie: string }, query: BrowseQuery): Promise<Browse[]> {
    const pages: Browse[] = [];
    let cursor: string | undefined;
    do {
      const { data, status } = await api.v1.folders.browse.get({ query: { ...query, cursor }, headers });
      expect(status).toBe(200);
      if (!data) throw new Error("browse returned no data");
      pages.push(data);
      cursor = data.nextCursor ?? undefined;
    } while (cursor);
    return pages;
  }

  const titles = (pages: Browse[]) =>
    pages.flatMap((page) => [...page.pinnedVideos, ...page.videos]).map((v) => v.title);

  it("returns at most 50 videos by default, with a cursor for the rest and the total", async () => {
    const session = await createSession();
    for (let index = 0; index < 51; index += 1) await insertVideo(session.orgId);

    const { data } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });

    expect(data?.videos).toHaveLength(50);
    expect(data?.nextCursor).toEqual(expect.any(String));
    expect(data?.videoCount).toBe(51);
  });

  it("pages pinned videos first, then newest first, without repeats", async () => {
    const session = await createSession();
    const base = Date.parse("2026-06-01T00:00:00Z");
    for (const [index, title] of ["e", "d", "c", "b", "a"].entries()) {
      await insertVideo(session.orgId, { title, createdAt: new Date(base + index * 1000), pinned: title === "e" });
    }

    const pages = await allPages(session.headers, { limit: 2 });

    expect(pages).toHaveLength(3);
    expect(titles(pages)).toEqual(["e", "a", "b", "c", "d"]);
    expect(pages[0]?.pinnedVideos.map((video) => video.title)).toEqual(["e"]);
    expect(pages.at(-1)?.nextCursor).toBeNull();
  });

  it("sorts, searches and filters on the server", async () => {
    const session = await createSession();
    await insertVideo(session.orgId, { title: "Bravo talk", status: "ready", views: 5 });
    await insertVideo(session.orgId, { title: "alpha talk", status: "ready", views: 9 });
    await insertVideo(session.orgId, { title: "Charlie demo", status: "processing", views: 1 });
    await insertVideo(session.orgId, { title: "Delta talk", status: "failed", views: 3 });

    expect(titles(await allPages(session.headers, { limit: 1, sort: "name" }))).toEqual([
      "alpha talk",
      "Bravo talk",
      "Charlie demo",
      "Delta talk",
    ]);
    expect(titles(await allPages(session.headers, { limit: 2, sort: "views" }))).toEqual([
      "alpha talk",
      "Bravo talk",
      "Delta talk",
      "Charlie demo",
    ]);
    expect(titles(await allPages(session.headers, { limit: 2, sort: "name", q: "TALK" }))).toEqual([
      "alpha talk",
      "Bravo talk",
      "Delta talk",
    ]);
    const processing = await allPages(session.headers, { status: "processing" });
    expect(titles(processing)).toEqual(["Charlie demo"]);
    expect(processing[0]?.videoCount).toBe(1);
  });

  it("lists only folders with limit=0", async () => {
    const session = await createSession();
    await insertFolder(session.orgId, { name: "Clips" });
    await insertVideo(session.orgId);

    const { data } = await api.v1.folders.browse.get({ query: { limit: 0 }, headers: session.headers });

    expect(data?.folders).toHaveLength(1);
    expect(data?.videos).toEqual([]);
    expect(data?.videoCount).toBe(1);
  });

  it("refuses a cursor it did not issue, or one issued for another sort", async () => {
    const session = await createSession();
    await insertVideo(session.orgId);
    await insertVideo(session.orgId);

    const bad = await api.v1.folders.browse.get({ query: { cursor: "nope" }, headers: session.headers });
    expect(bad.status).toBe(400);

    const { data } = await api.v1.folders.browse.get({ query: { limit: 1 }, headers: session.headers });
    const other = await api.v1.folders.browse.get({
      query: { limit: 1, sort: "name", cursor: data?.nextCursor ?? "" },
      headers: session.headers,
    });
    expect(other.status).toBe(400);
  });
});

describe("updating a folder", () => {
  it("answers 400, not 500, for an empty body", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);

    const { status } = await api.v1.folders({ id: folder.id }).patch({}, { headers: session.headers });
    expect(status).toBe(400);
  });

  it("takes only an https URL of at most 2048 characters as the cover image", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const item = api.v1.folders({ id: folder.id });

    expect((await item.patch({ coverImageUrl: "javascript:alert(1)" }, { headers: session.headers })).status).toBe(400);
    expect(
      (await item.patch({ coverImageUrl: `https://img.example/${"a".repeat(2048)}` }, { headers: session.headers }))
        .status,
    ).toBe(400);
    const { status, data } = await item.patch(
      { coverImageUrl: "https://img.example/cover.jpg" },
      { headers: session.headers },
    );
    expect(status).toBe(200);
    expect(data?.coverImageUrl).toBe("https://img.example/cover.jpg");
  });
});

describe("a folder's default for new videos (defaultVideoPrivate)", () => {
  it("creates a folder from a name alone, with private videos by default", async () => {
    const session = await createSession();

    const { status, data } = await api.v1.folders.post({ name: "Clips" }, { headers: session.headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({ name: "Clips", color: "#64748b", pinned: false, defaultVideoPrivate: true });
  });

  it("makes videos created in a public-by-default folder public, unless they ask otherwise", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId, { defaultVideoPrivate: false });
    const create = (visibility?: "private" | "public") =>
      api.v1.videos.post(
        { filename: "clip.mp4", contentType: "video/mp4", folderId: folder.id, ...(visibility ? { visibility } : {}) },
        { headers: session.headers },
      );

    expect((await create()).data?.data.visibility).toBe("public");
    expect((await create("private")).data?.data.visibility).toBe("private");
    const upload = await api.v1.uploads.post(
      { corsOrigin: "https://customer.example", video: { folderId: folder.id } },
      { headers: session.headers },
    );
    const { data: video } = await api.v1.videos({ id: upload.data?.videoId ?? "" }).get({ headers: session.headers });
    expect(video?.visibility).toBe("public");
  });

  it("keeps videos private in a private-by-default folder and at the top level", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId, { defaultVideoPrivate: true });
    for (const folderId of [folder.id, null]) {
      const { data } = await api.v1.videos.post(
        { filename: "clip.mp4", contentType: "video/mp4", folderId },
        { headers: session.headers },
      );
      expect(data?.data.visibility).toBe("private");
    }
  });
});

async function folderOf(videoId: string) {
  const [row] = await db.select({ folderId: videos.folderId }).from(videos).where(eq(videos.id, videoId));
  return row?.folderId;
}

async function parentOf(folderId: string) {
  const [row] = await db.select({ parentId: folders.parentId }).from(folders).where(eq(folders.id, folderId));
  return row?.parentId;
}

// API-28: deleting a folder never takes its contents with it.
describe("deleting a folder", () => {
  it("deletes an empty folder", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    // A trashed video does not make a folder look full.
    const trashed = await insertVideo(session.orgId, { folderId: folder.id, deletedAt: new Date() });

    const { data, status } = await api.v1.folders({ id: folder.id }).delete(undefined, { headers: session.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "deleted", folderId: folder.id, movedTo: null, movedFolders: 0, movedVideos: 0 });
    expect(await folderOf(trashed.id)).toBeNull();
  });

  it("refuses a folder with folders or videos inside, and changes nothing", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const child = await insertFolder(session.orgId, { parentId: folder.id });
    const video = await insertVideo(session.orgId, { folderId: folder.id });

    const { error, status } = await api.v1.folders({ id: folder.id }).delete(undefined, { headers: session.headers });

    expect(status).toBe(409);
    expect(JSON.stringify(error?.value)).toContain("not empty (1 folders, 1 videos)");
    expect(await parentOf(child.id)).toBe(folder.id);
    expect(await folderOf(video.id)).toBe(folder.id);
  });

  it("with moveContents, moves the folders and videos up to the parent and keeps everything below", async () => {
    const session = await createSession();
    const top = await insertFolder(session.orgId, { name: "Top" });
    const middle = await insertFolder(session.orgId, { name: "Middle", parentId: top.id });
    const child = await insertFolder(session.orgId, { name: "Child", parentId: middle.id });
    const grandchild = await insertFolder(session.orgId, { name: "Grandchild", parentId: child.id });
    const video = await insertVideo(session.orgId, { folderId: middle.id });
    const trashed = await insertVideo(session.orgId, { folderId: middle.id, deletedAt: new Date() });
    const deep = await insertVideo(session.orgId, { folderId: grandchild.id });

    const { data, status } = await api.v1
      .folders({ id: middle.id })
      .delete(undefined, { query: { moveContents: true }, headers: session.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "deleted", folderId: middle.id, movedTo: top.id, movedFolders: 1, movedVideos: 1 });
    expect(await parentOf(child.id)).toBe(top.id);
    expect(await parentOf(grandchild.id)).toBe(child.id);
    expect(await folderOf(video.id)).toBe(top.id);
    expect(await folderOf(trashed.id)).toBe(top.id);
    expect(await folderOf(deep.id)).toBe(grandchild.id);
    expect(await parentOf(middle.id)).toBeUndefined();
  });

  it("with moveContents, moves a top-level folder's contents to the root", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const child = await insertFolder(session.orgId, { parentId: folder.id });
    const video = await insertVideo(session.orgId, { folderId: folder.id });

    const { data } = await api.v1
      .folders({ id: folder.id })
      .delete(undefined, { query: { moveContents: true }, headers: session.headers });

    expect(data).toEqual(expect.objectContaining({ movedTo: null, movedFolders: 1, movedVideos: 1 }));
    expect(await parentOf(child.id)).toBeNull();
    expect(await folderOf(video.id)).toBeNull();
  });

  it("lets only one of two crossing moves through, so no loop forms", async () => {
    const session = await createSession();
    const first = await insertFolder(session.orgId, { name: "First" });
    const second = await insertFolder(session.orgId, { name: "Second" });

    const results = await Promise.all([
      api.v1.folders({ id: first.id }).patch({ parentId: second.id }, { headers: session.headers }),
      api.v1.folders({ id: second.id }).patch({ parentId: first.id }, { headers: session.headers }),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual([200, 400]);
    const parents = [await parentOf(first.id), await parentOf(second.id)];
    expect(parents.filter((parent) => parent === null)).toHaveLength(1);
  });
});
