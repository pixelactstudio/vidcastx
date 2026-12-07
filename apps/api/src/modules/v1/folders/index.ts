import { accessControl } from "@server/auth";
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
    response: { 200: FolderDetail, 404: ErrorResponse },
  })

  .patch(
    "/",
    async ({ folder, body, principal, status }) => {
      try {
        const updated = await FolderService.update(folder.id, principal.orgId, body);
        if (!updated) return status(404, { error: "Folder not found" });
        return presentFolder(updated);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to update folder";
        return status(400, { error: message });
      }
    },
    {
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
    async ({ query, principal }) => {
      const parentId = query.parentId ?? null;
      return await FolderService.browse(principal.orgId, parentId);
    },
    {
      query: BrowseQuery,
      response: { 200: BrowseResponse, 400: ErrorResponse },
    },
  )

  .post(
    "/",
    async ({ body, principal, status }) => {
      try {
        return presentFolder(await FolderService.create(principal.orgId, principal.userId, body));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to create folder";
        return status(400, { error: message });
      }
    },
    {
      body: CreateFolderBody,
      response: { 200: FolderDetail, 400: ErrorResponse },
    },
  )

  .use(folderItemController);
