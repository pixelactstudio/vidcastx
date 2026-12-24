import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { failureCodeSchema } from "../videos/model";

const _folderSelect = createSelectSchema(folders);
const _videoSelect = createSelectSchema(videos);

// Allowlist (fail closed): orgId and createdById stay internal.
const FOLDER_DETAIL_FIELDS = [
  "id",
  "name",
  "parentId",
  "visibility",
  "color",
  "coverImageUrl",
  "description",
  "pinned",
  "defaultVideoPrivate",
  "createdAt",
  "updatedAt",
] as const;

export const FolderDetail = t.Pick(_folderSelect, FOLDER_DETAIL_FIELDS);

export const FolderSummary = t.Composite([
  t.Pick(_folderSelect, [
    "id",
    "name",
    "parentId",
    "visibility",
    "color",
    "coverImageUrl",
    "pinned",
    "createdAt",
    "updatedAt",
  ]),
  t.Object({
    videoCount: t.Number({ description: "Videos directly in the folder, outside the trash" }),
    totalVideoCount: t.Number({ description: "Videos in the folder and every folder below it, outside the trash" }),
    subfolderCount: t.Number(),
  }),
]);

export const VideoSummary = t.Composite([
  t.Pick(_videoSelect, [
    "id",
    "title",
    "folderId",
    "visibility",
    "pinned",
    "duration",
    "views",
    "status",
    "playbackId",
    "playbackPolicy",
    "createdAt",
    "updatedAt",
  ]),
  t.Object({
    thumbnailUrl: t.Optional(t.Nullable(t.String())),
    previewUrl: t.Optional(t.Nullable(t.String())),
    playbackUrl: t.Optional(t.Nullable(t.String())),
    failureReason: t.Nullable(t.String()),
    failureCode: failureCodeSchema(),
    progress: t.Nullable(t.Integer({ description: "Percent of the running transcode while `processing`" })),
    canEdit: t.Boolean({ description: "Whether you may change this video" }),
  }),
]);

export const BrowseQuery = t.Object({
  parentId: t.Optional(t.String({ pattern: "^fld_" })),
  limit: t.Optional(
    t.Numeric({
      minimum: 0,
      maximum: 100,
      default: 50,
      description: "Videos per page, 50 by default. 0 lists the folders and the video count only.",
    }),
  ),
  cursor: t.Optional(
    t.String({
      minLength: 1,
      description:
        "`nextCursor` from the previous page, with the same `sort`, `status` and `q`. Later pages carry videos only.",
    }),
  ),
  // Not t.UnionEnum: it defaults to its first value and would hide the parameter's absence.
  sort: t.Optional(
    t.Union(
      // Spelled out: a mapped array loses the literal types, and `query.sort` would type as undefined.
      [t.Literal("newest"), t.Literal("oldest"), t.Literal("name"), t.Literal("views"), t.Literal("duration")],
      { description: "`newest` by default" },
    ),
  ),
  status: t.Optional(
    t.Union([t.Literal("all"), t.Literal("ready"), t.Literal("processing"), t.Literal("failed")], {
      description: "`processing` is every status still being worked on (uploaded, queued, dispatched, processing)",
    }),
  ),
  q: t.Optional(t.String({ minLength: 1, maxLength: 200, description: "Only videos whose title contains this text" })),
});

export const BrowseResponse = t.Object({
  // A separate schema instance: Elysia mutates compiled response schemas, and
  // sharing FolderDetail with the detail route broke this union after the
  // detail route had been hit once.
  folder: t.Nullable(t.Pick(_folderSelect, FOLDER_DETAIL_FIELDS)),
  ancestors: t.Array(t.Pick(_folderSelect, ["id", "name", "parentId"])),
  folders: t.Array(FolderSummary),
  videos: t.Array(VideoSummary),
  pinnedFolders: t.Array(FolderSummary),
  pinnedVideos: t.Array(VideoSummary),
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page of videos; null on the last." })),
  videoCount: t.Number({ description: "How many videos in this folder match the filters, across every page" }),
});

export const FolderIdParam = t.Object({
  id: t.String({ pattern: "^fld_" }),
});

/** An image for the folder's card: an https URL, at most 2048 characters. */
const CoverImageUrl = t.String({ pattern: String.raw`^https://\S+$`, maxLength: 2048 });

/** Kept for compatibility; it changes nothing and will be removed. Every video has its own visibility. */
const FolderVisibility = t.Union([t.Literal("private"), t.Literal("public")], {
  deprecated: true,
  description:
    "Deprecated: stored and returned, with no effect. Each video's own `visibility` decides who can play it.",
});

const DefaultVideoPrivate = t.Boolean({
  description:
    "Whether videos created in this folder without a `visibility` start private (`true`, the default) or public. Applies to uploads, direct uploads, uploads from a URL and MCP; live recordings take their stream's visibility.",
});

export const CreateFolderBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 60 }),
  parentId: t.Optional(t.Nullable(t.String({ pattern: "^fld_" }))),
  visibility: t.Optional(FolderVisibility),
  color: t.Optional(t.String({ pattern: "^#[0-9a-fA-F]{6}$", description: "`#64748b` (slate) by default" })),
  coverImageUrl: t.Optional(t.Nullable(CoverImageUrl)),
  description: t.Optional(t.Nullable(t.String({ maxLength: 280 }))),
  pinned: t.Optional(t.Boolean({ description: "`false` by default" })),
  defaultVideoPrivate: t.Optional(DefaultVideoPrivate),
});

export const UpdateFolderBody = t.Partial(
  t.Object(
    {
      name: t.String({ minLength: 1, maxLength: 60 }),
      parentId: t.Nullable(t.String({ pattern: "^fld_" })),
      visibility: FolderVisibility,
      color: t.String({ pattern: "^#[0-9a-fA-F]{6}$" }),
      coverImageUrl: t.Nullable(CoverImageUrl),
      description: t.Nullable(t.String({ maxLength: 280 })),
      pinned: t.Boolean(),
      defaultVideoPrivate: DefaultVideoPrivate,
    },
    { minProperties: 1, description: "Send at least one field; only those change." },
  ),
);

export const ErrorResponse = t.Object({ error: t.String() });
export const DeleteFolderQuery = t.Object({
  moveContents: t.Optional(
    t.BooleanString({
      description:
        "Delete a folder that is not empty: its folders and videos move up to its parent (the root for a top-level folder). Without it, a folder with contents answers `409`.",
    }),
  ),
});

export const DeleteResponse = t.Object({
  status: t.Literal("deleted"),
  folderId: t.String(),
  movedTo: t.Nullable(t.String({ description: "Where the contents went: the parent folder, or null for the root" })),
  movedFolders: t.Number({ description: "Folders moved up" }),
  movedVideos: t.Number({ description: "Videos moved up, outside the trash" }),
});
