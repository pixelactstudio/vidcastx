import { describe, expect, it } from "vitest";

import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const INTERNAL_FOLDER_FIELDS = ["orgId", "createdById"];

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

describe("unexpected database errors", () => {
  it("answers 500 with a generic message instead of the database error", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);

    // Postgres rejects NUL bytes in text, so this update fails inside the driver.
    const { status, error } = await api.v1
      .folders({ id: folder.id })
      .patch({ name: "bad\u0000name" }, { headers: session.headers });
    expect(status).toBe(500);
    expect(error?.value).toEqual({ error: "Internal server error" });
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
