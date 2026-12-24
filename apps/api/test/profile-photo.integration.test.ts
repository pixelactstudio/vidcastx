import { app } from "@server/app";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function upload(headers: { cookie: string }, bytes: Uint8Array<ArrayBuffer>) {
  const form = new FormData();
  form.set("image", new File([bytes], "me.png", { type: "image/png" }));
  return app.handle(new Request("http://localhost/api/v1/me/photo", { method: "POST", headers, body: form }));
}

async function imageOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ image: user.image }).from(user).where(eq(user.id, userId));
  return row?.image ?? null;
}

describe("/api/v1/me/photo", () => {
  it("stores the photo privately, serves it through the API and removes it", async () => {
    const owner = await createSession();

    expect((await upload(owner.headers, PNG)).status).toBe(200);
    const image = await imageOf(owner.userId);
    expect(image).toContain(`/api/v1/avatars/${owner.userId}/`);
    const served = await app.handle(new Request(image ?? ""));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");

    const removed = await api.v1.me.photo.delete(undefined, { headers: owner.headers });
    expect(removed.status).toBe(200);
    expect(await imageOf(owner.userId)).toBeNull();
    expect([...storage().objects].filter((key) => key.startsWith("avatars/"))).toEqual([]);
  });

  it("refuses a file that is not an image, and a caller who is not signed in", async () => {
    const owner = await createSession();
    expect((await upload(owner.headers, new TextEncoder().encode("hello"))).status).toBe(400);
    expect((await upload({ cookie: "" }, PNG)).status).toBe(401);
  });
});
