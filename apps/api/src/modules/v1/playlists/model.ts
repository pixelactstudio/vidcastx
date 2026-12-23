import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { playlists } from "@vidcastx/database/schema/playlist-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

const _playlistSelect = createSelectSchema(playlists);
const _videoSelect = createSelectSchema(videos);

/** Videos one playlist holds at most. */
export const MAX_PLAYLIST_VIDEOS = 500;

// Allowlist (fail closed): orgId stays internal.
const PLAYLIST_FIELDS = [
  "id",
  "title",
  "description",
  "visibility",
  "playbackId",
  "createdBy",
  "createdAt",
  "updatedAt",
] as const;

export const PlaylistSummary = t.Composite([
  t.Pick(_playlistSelect, PLAYLIST_FIELDS),
  t.Object({
    videoCount: t.Integer({ minimum: 0 }),
    duration: t.Number({ description: "Seconds of every video in it added up, the trash left out" }),
    thumbnailUrl: t.Nullable(t.String({ description: "The first video's poster" })),
    containsVideo: t.Optional(t.Boolean({ description: "Whether the playlist holds the video named by `videoId`" })),
  }),
]);

export const PlaylistVideo = t.Composite([
  t.Pick(_videoSelect, ["id", "title", "status", "visibility", "duration", "playbackId"]),
  t.Object({
    position: t.Integer({ minimum: 0 }),
    thumbnailUrl: t.Nullable(t.String()),
    trashed: t.Boolean({ description: "The video is in the trash; public pages skip it" }),
    skipped: t.Nullable(
      t.Union([t.Literal("trashed"), t.Literal("taken_down"), t.Literal("not_ready"), t.Literal("private")], {
        description: "Why the playlist's public page and embed leave the video out; null when they show it",
      }),
    ),
  }),
]);

export const PlaylistDetail = t.Composite([
  t.Pick(_playlistSelect, PLAYLIST_FIELDS),
  t.Object({ videoCount: t.Integer({ minimum: 0 }), videos: t.Array(PlaylistVideo) }),
]);

export const PlaylistListResponse = t.Object({ playlists: t.Array(PlaylistSummary) });

export const PlaylistListQuery = t.Object({
  videoId: t.Optional(t.String({ description: "Mark the playlists that hold this video (`containsVideo`)" })),
});

const Title = t.String({ minLength: 1, maxLength: 200 });
const Description = t.Nullable(t.String({ maxLength: 5000 }));
const Visibility = t.Union([t.Literal("public"), t.Literal("private")], {
  description: "`public`: the page and embed at `playbackId` work for anyone. `private` (default): only the team",
});
const VideoIds = t.Array(t.String(), { maxItems: MAX_PLAYLIST_VIDEOS, description: "Video IDs in playing order" });

export const CreatePlaylistBody = t.Object({
  title: Title,
  description: t.Optional(Description),
  visibility: t.Optional(Visibility),
  videoIds: t.Optional(VideoIds),
});

export const UpdatePlaylistBody = t.Object({
  title: t.Optional(Title),
  description: t.Optional(Description),
  visibility: t.Optional(Visibility),
});

export const SetPlaylistVideosBody = t.Object({ videoIds: VideoIds });
export const AddPlaylistVideoBody = t.Object({
  videoId: t.String(),
  position: t.Optional(t.Integer({ minimum: 0, description: "Where to insert it (0 is first); the end by default" })),
});

export const MovePlaylistVideoBody = t.Object({
  position: t.Integer({ minimum: 0, description: "Where it goes (0 is first); past the end is last" }),
});

export const PlaylistIdParam = t.Object({ id: t.String() });
export const PlaylistVideoParam = t.Object({ id: t.String(), videoId: t.String() });
export const ErrorResponse = t.Object({ error: t.String() });

/** One video of a public playlist page: only what a viewer sees. */
export const PublicPlaylistVideo = t.Object({
  playbackId: t.String(),
  title: t.String(),
  description: t.Nullable(t.String()),
  duration: t.Nullable(t.Number({ description: "Duration in seconds" })),
  aspectRatio: t.Nullable(t.String()),
  posterUrl: t.Nullable(t.String()),
});

export const PublicPlaylistResponse = t.Object({
  playbackId: t.String(),
  title: t.String(),
  description: t.Nullable(t.String()),
  videos: t.Array(PublicPlaylistVideo, { description: "Its public, ready videos in order" }),
  branding: t.Object(
    {
      name: t.Nullable(t.String()),
      logoUrl: t.Nullable(t.String()),
      accentColor: t.Nullable(t.String()),
      playerColor: t.Nullable(t.String()),
    },
    { description: "The organization's look, as on its watch pages" },
  ),
});

export const PublicPlaylistParams = t.Object({ playbackId: t.String({ pattern: "^plb_[A-Za-z0-9]+$" }) });
