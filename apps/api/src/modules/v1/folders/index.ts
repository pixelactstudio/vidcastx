import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  BrowseQuery,
  BrowseResponse,
  CreateFolderBody,
  DeleteResponse,
  ErrorResponse,
  FolderDetail,
  FolderIdParam,
  UpdateFolderBody,
} from "./model";
import { decodeBrowseCursor } from "./browse-cursor";
import { FolderService, presentFolder } from "./service";

const folderItemController = new Elysia({
  prefix: "/:id",
  name: "folder-item-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: FolderIdParam })
  .resolve(async ({ params, principal, status }) => {
    const folder = await FolderService.getByIdIfOwner(params.id, principal.orgId);
    if (!folder) return status(404, { error: "Folder not found" });
    return { folder };
  })

  .get("/", ({ folder }) => presentFolder(folder), {
    detail: operation("Folders", "Get a folder"),
    response: { 200: FolderDetail, 404: ErrorResponse },
  })

  .patch(
    "/",
    async ({ folder, body, principal, status }) => {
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
    async ({ folder, principal, status }) => {
      const ok = await FolderService.delete(folder.id, principal.orgId);
      if (!ok) return status(404, { error: "Folder not found" });
      return { status: "deleted" as const, folderId: folder.id };
    },
    {
      requireManager: true,
      detail: operation("Folders", "Delete a folder", {
        description: "Needs an owner or admin role (API keys qualify).",
      }),
      response: { 200: DeleteResponse, 403: ErrorResponse, 404: ErrorResponse },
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
      return await FolderService.browse(principal.orgId, query.parentId ?? null, {
        limit: query.limit ?? 50,
        sort,
        status: query.status ?? "all",
        q: query.q,
        cursor,
      });
    },
    {
      detail: operation("Folders", "Browse the library", {
        description:
          "The folders and videos directly inside a folder (the root when `parentId` is omitted), with the folder's ancestors. Videos come a page at a time (`limit`, 50 by default), pinned first and then by `sort`; pass `nextCursor` as `cursor` for the next page. `videoCount` counts every video the filters match.",
      }),
      query: BrowseQuery,
      response: { 200: BrowseResponse, 400: ErrorResponse },
    },
  )

  .post(
    "/",
    async ({ body, principal, status }) => {
      const result = await FolderService.create(principal.orgId, principal.userId, body);
      if (!result.ok) return status(400, { error: result.error });
      return presentFolder(result.folder);
    },
    {
      detail: operation("Folders", "Create a folder"),
      body: CreateFolderBody,
      response: { 200: FolderDetail, 400: ErrorResponse },
    },
  )

  .use(folderItemController);
