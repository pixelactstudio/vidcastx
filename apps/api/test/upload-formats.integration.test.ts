import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

describe("accepted upload formats (CFGM-12)", () => {
  it.each([
    ["master.mxf", "application/mxf"],
    ["broadcast.ts", "video/mp2t"],
    ["camera.dv", "application/octet-stream"],
  ])("accepts %s declared as %s", async (filename, contentType) => {
    const owner = await createSession();

    const { status, data } = await api.v1.videos.post({ filename, contentType }, { headers: owner.headers });

    expect(status).toBe(200);
    const extension = filename.split(".").at(-1) ?? "";
    const [row] = await db
      .select({ key: videos.masterAccessUrl })
      .from(videos)
      .where(eq(videos.id, data?.data.id ?? ""));
    expect(row?.key).toBe(`raw/${owner.orgId}/${data?.data.id ?? ""}.${extension}`);
  });

  it("refuses a type that is not a video container's, whatever the extension", async () => {
    const owner = await createSession();

    const { status } = await api.v1.videos.post(
      { filename: "page.mp4", contentType: "text/html" },
      { headers: owner.headers },
    );

    expect(status).toBe(400);
  });
});
