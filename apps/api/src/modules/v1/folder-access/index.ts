import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  ErrorResponse,
  FolderAccessEntry,
  FolderAccessListResponse,
  FolderAccessUserParam,
  SetFolderAccessBody,
} from "./model";
import { FolderAccessService } from "./service";

/**
 * Per-folder permissions (MKT-16): owners and admins limit a member or a
 * viewer to some folders. A limited person sees only those folders, the
 * folders inside them and their videos; the library root is hidden.
 */
export const folderAccessController = new Elysia({
  prefix: "/folder-access",
  name: "folder-access-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/",
    async function listFolderAccess({ principal }) {
      const [members, folders] = await Promise.all([
        FolderAccessService.list(principal.orgId),
        FolderAccessService.folders(principal.orgId),
      ]);
      return { members, folders };
    },
    {
      requireManager: true,
      detail: operation("Organization", "List folder access", {
        description: "Every member and viewer, and the folders each is limited to. Owners and admins see everything.",
      }),
      response: { 200: FolderAccessListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .put(
    "/:userId",
    async function setFolderAccess({ params, body, principal, request, status }) {
      const result = await FolderAccessService.set(principal.orgId, params.userId, body, principal.userId);
      if (!result.ok) return status(result.code, { error: result.error });
      const { access } = result;
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "member.folder_access_changed",
        targetType: "member",
        targetId: access.userId,
        targetLabel: `${access.name} <${access.email}>`,
        details: {
          restricted: access.restricted,
          folders: access.folders.map((folder) => folder.name).join(", "),
        },
      });
      return access;
    },
    {
      requireManager: true,
      detail: operation("Organization", "Set a member's folder access", {
        description:
          "`restricted: true` limits the member or viewer to `folderIds` (and the folders inside them); an empty list leaves them with nothing. `restricted: false` gives the whole library back.",
      }),
      params: FolderAccessUserParam,
      body: SetFolderAccessBody,
      response: {
        200: FolderAccessEntry,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  );
