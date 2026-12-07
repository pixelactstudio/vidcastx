import { describe, expect, it } from "bun:test";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertFolder, insertVideo } from "./helpers/fixtures";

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
