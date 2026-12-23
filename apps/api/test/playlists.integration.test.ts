import { describe, expect, it } from "vitest";

import { asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { playlistItems, playlists } from "@vidcastx/database/schema/playlist-schema";
import { insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createLimitedSession, createSession } from "./helpers/auth";
import { call } from "./helpers/http";

useTestApp();

interface PlaylistBody {
  id: string;
  playbackId: string;
  videoCount: number;
  videos: { id: string; position: number }[];
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

describe("playlists", () => {
  it("creates a playlist, reorders, inserts and removes videos", async () => {
    const owner = await createSession();
    const [a, b, c] = await Promise.all([
      insertVideo(owner.orgId, { status: "ready" }),
      insertVideo(owner.orgId, { status: "ready" }),
      insertVideo(owner.orgId, { status: "ready" }),
    ]);

    const created = await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "Course", videoIds: [a.id, b.id] },
    });
    expect(created.status).toBe(200);
    const playlist = await json<PlaylistBody>(created);
    expect(playlist.playbackId).toMatch(/^plb_/);
    expect(playlist.videos.map((video) => video.id)).toEqual([a.id, b.id]);

    const reordered = await call("PUT", `/playlists/${playlist.id}/videos`, {
      headers: owner.headers,
      body: { videoIds: [b.id, a.id] },
    });
    expect((await json<PlaylistBody>(reordered)).videos.map((video) => video.id)).toEqual([b.id, a.id]);

    const inserted = await call("POST", `/playlists/${playlist.id}/videos`, {
      headers: owner.headers,
      body: { videoId: c.id, position: 1 },
    });
    const withC = await json<PlaylistBody>(inserted);
    expect(withC.videos.map((video) => [video.id, video.position])).toEqual([
      [b.id, 0],
      [c.id, 1],
      [a.id, 2],
    ]);

    const move = async (videoId: string, position: number) =>
      (
        await json<PlaylistBody>(
          await call("PATCH", `/playlists/${playlist.id}/videos/${videoId}`, {
            headers: owner.headers,
            body: { position },
          }),
        )
      ).videos.map((video) => [video.id, video.position]);
    expect(await move(a.id, 0)).toEqual([
      [a.id, 0],
      [b.id, 1],
      [c.id, 2],
    ]);
    expect(await move(a.id, 99)).toEqual([
      [b.id, 0],
      [c.id, 1],
      [a.id, 2],
    ]);

    const removed = await call("DELETE", `/playlists/${playlist.id}/videos/${b.id}`, { headers: owner.headers });
    expect((await json<PlaylistBody>(removed)).videos.map((video) => video.id)).toEqual([c.id, a.id]);

    const listed = await call("GET", `/playlists?videoId=${a.id}`, { headers: owner.headers });
    expect(await listed.json()).toMatchObject({ playlists: [{ id: playlist.id, videoCount: 2, containsVideo: true }] });
  });

  it("gives every video its own position when several people change the playlist at once", async () => {
    const { orgId, headers } = await createSession();
    const videos = await Promise.all(Array.from({ length: 10 }, async () => insertVideo(orgId, { status: "ready" })));
    const [moved, removed, ...added] = videos.map((video) => video.id);
    if (!moved || !removed) throw new Error("no videos");
    const created = await call("POST", "/playlists", {
      headers,
      body: { title: "Course", videoIds: [moved, removed] },
    });
    const path = `/playlists/${(await json<PlaylistBody>(created)).id}/videos`;

    const responses = await Promise.all([
      ...added.map(async (videoId) => call("POST", path, { headers, body: { videoId } })),
      call("PATCH", `${path}/${moved}`, { headers, body: { position: 5 } }),
      call("DELETE", `${path}/${removed}`, { headers }),
    ]);

    expect(responses.map((response) => response.status)).toEqual(responses.map(() => 200));
    const rows = await db
      .select({ videoId: playlistItems.videoId, position: playlistItems.position })
      .from(playlistItems)
      .innerJoin(playlists, eq(playlists.id, playlistItems.playlistId))
      .where(eq(playlists.orgId, orgId))
      .orderBy(asc(playlistItems.position));
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(rows.map((row) => row.videoId).toSorted()).toEqual([moved, ...added].toSorted());
  });

  it("lists each playlist with its length and its first poster", async () => {
    const owner = await createSession();
    const plain = await insertVideo(owner.orgId, { status: "ready", visibility: "public", duration: 60 });
    const cover = await insertVideo(owner.orgId, { status: "ready", visibility: "public", duration: 30 });
    await insertAsset(cover.id, "thumbnail", `thumbnails/${owner.orgId}/${cover.id}.jpg`);
    await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "Course", videoIds: [plain.id, cover.id] },
    });

    const listed = await json<{ playlists: { duration: number; thumbnailUrl: string | null }[] }>(
      await call("GET", "/playlists", { headers: owner.headers }),
    );
    expect(listed.playlists[0]?.duration).toBe(90);
    expect(listed.playlists[0]?.thumbnailUrl).toContain(cover.playbackId);
  });

  it("refuses videos of another organization and duplicates", async () => {
    const owner = await createSession();
    const other = await createSession();
    const mine = await insertVideo(owner.orgId);
    const theirs = await insertVideo(other.orgId);

    const foreign = await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "X", videoIds: [theirs.id] },
    });
    expect(foreign.status).toBe(400);
    const twice = await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "X", videoIds: [mine.id, mine.id] },
    });
    expect(twice.status).toBe(400);
  });

  it("lets a member change only the playlists they made", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const ownersPlaylist = await json<PlaylistBody>(
      await call("POST", "/playlists", { headers: owner.headers, body: { title: "Owner's" } }),
    );
    const membersPlaylist = await json<PlaylistBody>(
      await call("POST", "/playlists", { headers: member.headers, body: { title: "Member's" } }),
    );

    const refused = await call("PATCH", `/playlists/${ownersPlaylist.id}`, {
      headers: member.headers,
      body: { title: "Mine now" },
    });
    expect(refused.status).toBe(403);
    const allowed = await call("PATCH", `/playlists/${membersPlaylist.id}`, {
      headers: member.headers,
      body: { title: "Renamed" },
    });
    expect(allowed.status).toBe(200);
  });

  it("shows a public playlist's public, ready videos to anyone, and hides private playlists", async () => {
    const owner = await createSession();
    const shown = await insertVideo(owner.orgId, { status: "ready", visibility: "public", title: "Lesson 1" });
    await insertAsset(shown.id, "thumbnail", `thumbnails/${owner.orgId}/${shown.id}.jpg`);
    const privateVideo = await insertVideo(owner.orgId, { status: "ready", visibility: "private" });
    const processing = await insertVideo(owner.orgId, { status: "processing", visibility: "public" });
    const takenDown = await insertVideo(owner.orgId, {
      status: "ready",
      visibility: "public",
      takenDownAt: new Date(),
    });
    const playlist = await json<PlaylistBody>(
      await call("POST", "/playlists", {
        headers: owner.headers,
        body: { title: "Showcase", videoIds: [privateVideo.id, shown.id, processing.id, takenDown.id] },
      }),
    );

    const hidden = await call("GET", `/playback/playlists/${playlist.playbackId}`);
    expect(hidden.status).toBe(404);

    await call("PATCH", `/playlists/${playlist.id}`, { headers: owner.headers, body: { visibility: "public" } });
    const page = await call("GET", `/playback/playlists/${playlist.playbackId}`, {
      headers: { origin: "https://elsewhere.example" },
    });
    expect(page.status).toBe(200);
    expect(page.headers.get("access-control-allow-origin")).toBe("*");
    const body = await json<{
      title: string;
      videos: { playbackId: string; title: string; posterUrl: string | null }[];
    }>(page);
    expect(body.title).toBe("Showcase");
    expect(body.videos).toHaveLength(1);
    expect(body).toMatchObject({ branding: { name: null, logoUrl: null } });
    expect(body.videos[0]).toMatchObject({ playbackId: shown.playbackId, title: "Lesson 1" });
    expect(body.videos[0]?.posterUrl).toContain(`/playback/${shown.playbackId}/thumbnail.jpg`);
    expect(JSON.stringify(body)).not.toContain(shown.id);
  });
});

describe("playlist videos the public page skips", () => {
  it("says why each one is left out", async () => {
    const owner = await createSession();
    const shown = await insertVideo(owner.orgId, { status: "ready", visibility: "public" });
    const hidden = await insertVideo(owner.orgId, { status: "ready", visibility: "private" });
    const running = await insertVideo(owner.orgId, { status: "processing", visibility: "public" });
    const down = await insertVideo(owner.orgId, { status: "ready", visibility: "public", takenDownAt: new Date() });

    const created = await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "Course", videoIds: [shown.id, hidden.id, running.id, down.id] },
    });

    const { videos } = await json<{ videos: { skipped: string | null }[] }>(created);
    expect(videos.map((video) => video.skipped)).toEqual([null, "private", "not_ready", "taken_down"]);
  });

  it("does not let another member move a video", async () => {
    const owner = await createSession();
    const other = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const created = await call("POST", "/playlists", {
      headers: owner.headers,
      body: { title: "Course", videoIds: [video.id] },
    });
    const { id } = await json<PlaylistBody>(created);
    const path = `/playlists/${id}/videos/${video.id}`;
    expect((await call("PATCH", path, { headers: other.headers, body: { position: 0 } })).status).toBe(403);
    const missing = `/playlists/${id}/videos/vid_missing`;
    expect((await call("PATCH", missing, { headers: owner.headers, body: { position: 0 } })).status).toBe(404);
  });
});

/** A playlist the limited member made, of which they see `b` and `d` only. */
async function mixedPlaylist() {
  const owner = await createSession();
  const theirs = await insertFolder(owner.orgId);
  const secret = await insertFolder(owner.orgId);
  const member = await createLimitedSession(owner.orgId, [theirs.id]);
  const insert = async (title: string, folderId: string | null) =>
    insertVideo(owner.orgId, { title, folderId, status: "ready", duration: 10 });
  const a = await insert("Secret A", secret.id);
  const b = await insert("Open B", theirs.id);
  const c = await insert("Secret C", null);
  const d = await insert("Open D", theirs.id);
  await insertAsset(a.id, "thumbnail", `thumbnails/${owner.orgId}/${a.id}.jpg`);
  const created = await call("POST", "/playlists", { headers: member.headers, body: { title: "Course" } });
  const { id } = await json<PlaylistBody>(created);
  await call("PUT", `/playlists/${id}/videos`, {
    headers: owner.headers,
    body: { videoIds: [a.id, b.id, c.id, d.id] },
  });
  const order = async (session: typeof owner) => {
    const response = await call("GET", `/playlists/${id}`, { headers: session.headers });
    return (await json<PlaylistBody>(response)).videos.map((video) => video.id);
  };
  return { owner, member, path: `/playlists/${id}`, a, b, c, d, order };
}

describe("a playlist with videos outside someone's folders", () => {
  it("does not show them, in the playlist or in the list", async () => {
    const { member, path, a, b, d } = await mixedPlaylist();

    const detail = await call("GET", path, { headers: member.headers });
    const text = await detail.text();
    expect(text).not.toContain("Secret");
    expect(JSON.parse(text)).toMatchObject({
      videoCount: 2,
      videos: [
        { id: b.id, position: 0 },
        { id: d.id, position: 1 },
      ],
    });
    const listed = await call("GET", `/playlists?videoId=${a.id}`, { headers: member.headers });
    expect(await listed.json()).toMatchObject({
      playlists: [{ videoCount: 2, duration: 20, thumbnailUrl: null, containsVideo: false }],
    });
  });

  it("refuses to add, move or remove them, as if they did not exist", async () => {
    const { owner, member, path, a, b, c, d, order } = await mixedPlaylist();
    const { headers } = member;

    expect((await call("POST", `${path}/videos`, { headers, body: { videoId: a.id } })).status).toBe(404);
    expect((await call("PUT", `${path}/videos`, { headers, body: { videoIds: [a.id] } })).status).toBe(400);
    expect((await call("POST", "/playlists", { headers, body: { title: "X", videoIds: [a.id] } })).status).toBe(400);
    expect((await call("PATCH", `${path}/videos/${a.id}`, { headers, body: { position: 1 } })).status).toBe(404);
    expect((await call("DELETE", `${path}/videos/${a.id}`, { headers })).status).toBe(404);
    expect(await order(owner)).toEqual([a.id, b.id, c.id, d.id]);
  });

  it("keeps them in place when the member changes the videos they see", async () => {
    const { owner, member, path, a, b, c, d, order } = await mixedPlaylist();
    const { headers } = member;

    await call("PATCH", `${path}/videos/${d.id}`, { headers, body: { position: 0 } });
    expect(await order(member)).toEqual([d.id, b.id]);
    expect(await order(owner)).toEqual([a.id, d.id, b.id, c.id]);

    await call("PUT", `${path}/videos`, { headers, body: { videoIds: [b.id, d.id] } });
    expect(await order(owner)).toEqual([a.id, b.id, d.id, c.id]);

    await call("PUT", `${path}/videos`, { headers, body: { videoIds: [] } });
    expect(await order(owner)).toEqual([a.id, c.id]);
  });
});
