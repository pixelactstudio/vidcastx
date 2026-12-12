import { accessControl } from "@server/auth";
import { inFolderScope, OUTSIDE_FOLDER_SCOPE } from "@server/auth/folder-scope";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { decodeBrowseCursor } from "./browse-cursor";
import {
  BrowseQuery,
  BrowseResponse,
  CreateFolderBody,
  DeleteFolderQuery,
  DeleteResponse,
  ErrorResponse,
  FolderDetail,
  FolderIdParam,
  UpdateFolderBody,
} from "./model";
import { FolderService, presentFolder } from "./service";

const folderItemController = new Elysia({
  prefix: "/:id",
  name: "folder-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: FolderIdParam })
  .resolve(async ({ params, principal, status }) => {
    const folder = await FolderService.getByIdIfOwner(params.id, principal.orgId);
    // A folder outside the caller's folders is "not found", never "forbidden" (MKT-16).
    if (!folder || !inFolderScope(principal.folderIds, folder.id)) return status(404, { error: "Folder not found" });
    return { folder };
  })

  .get("/", ({ folder }) => presentFolder(folder), {
    detail: operation("Folders", "Get a folder"),
    response: { 200: FolderDetail, 404: ErrorResponse },
  })

  .patch(
    "/",
    async ({ folder, body, principal, status }) => {
      if (body.parentId !== undefined && !inFolderScope(principal.folderIds, body.parentId)) {
        return status(400, { error: OUTSIDE_FOLDER_SCOPE });
      }
      const result = await FolderService.update(folder.id, principal.orgId, body);
      if (!result) return status(404, { error: "Folder not found" });
      if (!result.ok) return status(400, { error: result.error });
      return presentFolder(result.folder);
    },
    {
      detail: operation("Folders", "Update a folder"),
      body: UpdateFolderBody,
      response: { 200: FolderDetail, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/",
    async ({ folder, principal, query, status }) => {
      const result = await FolderService.delete(folder.id, principal.orgId, {
        moveContents: query.moveContents ?? false,
      });
      if (result.ok) {
        const { movedTo, movedFolders, movedVideos, movedVideoIds } = result;
        // Their videos now sit in the parent folder (AI-14).
        for (const videoId of movedVideoIds) await emitVideoEvent("video.updated", videoId);
        return { status: "deleted" as const, folderId: folder.id, movedTo, movedFolders, movedVideos };
      }
      if (result.reason === "not_found") return status(404, { error: "Folder not found" });
      return status(409, {
        error: `The folder is not empty (${String(result.folders)} folders, ${String(result.videos)} videos). Pass moveContents=true to move them to its parent and delete it.`,
      });
    },
    {
      requireManager: true,
      detail: operation("Folders", "Delete a folder", {
        description:
          "Deletes an empty folder. A folder with folders or videos inside answers `409` unless `moveContents=true`; then they move up to its parent (the root for a top-level folder), trashed videos included, and nothing else is deleted. Needs an owner or admin role (API keys qualify).",
      }),
      query: DeleteFolderQuery,
      response: { 200: DeleteResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  );

export const folderController = new Elysia({
  prefix: "/folders",
  name: "folder-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/browse",
    async ({ query, principal, status }) => {
      const sort = query.sort ?? "newest";
      const cursor = query.cursor === undefined ? undefined : decodeBrowseCursor(query.cursor, sort);
      if (cursor === null) return status(400, { error: "Invalid cursor" });
      const parentId = query.parentId ?? null;
      const scope = principal.folderIds;
      // Someone limited to some folders starts from those folders, and sees nothing outside them (MKT-16).
      if (scope !== null && parentId === null) return await FolderService.browseScopeRoot(principal.orgId, scope);
      if (!inFolderScope(scope, parentId)) return status(404, { error: "Folder not found" });
      const result = await FolderService.browse(principal.orgId, parentId, {
        limit: query.limit ?? 50,
        sort,
        status: query.status ?? "all",
        q: query.q,
        cursor,
      });
      return scope === null ? result : { ...result, ancestors: result.ancestors.filter((a) => scope.includes(a.id)) };
    },
    {
      detail: operation("Folders", "Browse the library", {
        description:
          "The folders and videos directly inside a folder (the root when `parentId` is omitted), with the folder's ancestors. Videos come a page at a time (`limit`, 50 by default), pinned first and then by `sort`; pass `nextCursor` as `cursor` for the next page. `videoCount` counts every video the filters match.",
      }),
      query: BrowseQuery,
      response: { 200: BrowseResponse, 400: ErrorResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/",
    async ({ body, principal, status }) => {
      if (!inFolderScope(principal.folderIds, body.parentId ?? null))
        return status(400, { error: OUTSIDE_FOLDER_SCOPE });
      const result = await FolderService.create(principal.orgId, principal.userId, body);
      if (!result.ok) return status(400, { error: result.error });
      return presentFolder(result.folder);
    },
    {
      detail: operation("Folders", "Create a folder", {
        description:
          "Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.",
      }),
      idempotent: true,
      body: CreateFolderBody,
      response: { 200: FolderDetail, 400: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse },
    },
  )

  .use(folderItemController);
