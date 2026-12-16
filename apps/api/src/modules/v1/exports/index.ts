import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import {
  exportDownloadUrl,
  listAccountExports,
  listOrganizationExports,
  presentExport,
  requestAccountExport,
  requestOrganizationExport,
} from "@server/exports/service";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse, ExportDownloadResponse, ExportIdParams, ExportListResponse, ExportResponse } from "./model";

const errors = { 401: ErrorResponse, 403: ErrorResponse };
const NOT_READY = "No ready export with this id";
const NO_USER = "API keys have no account to export; sign in instead";

/**
 * Exports of all of an organization's data (DATA-08): members, folders,
 * videos with their transcripts, captions, chapters and summaries, live
 * streams, webhook endpoints and API keys, as one JSON file with links to the
 * original files. Owners and admins (and API keys) only.
 */
export const organizationExportController = new Elysia({
  prefix: "/organization/exports",
  name: "organization-export-controller",
})
  .use(accessControl)
  // An export holds every video: someone limited to some folders cannot take one.
  .guard({ principal: true, requireFullLibrary: true })
  .get(
    "/",
    async function listOrganizationDataExports({ principal }) {
      const rows = await listOrganizationExports(principal.orgId);
      return { data: rows.map((row) => presentExport(row)) };
    },
    {
      requireManager: true,
      detail: operation("Organization", "List the organization's exports", {
        description: "The 20 most recent exports, whole-organization and discovery ones, newest first.",
      }),
      response: { 200: ExportListResponse, ...errors },
    },
  )
  .post(
    "/",
    async function requestOrganizationDataExport({ principal, request, status }) {
      const result = await requestOrganizationExport(principal.orgId, principal.userId);
      if (!result.ok) return status(409, { error: result.error });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "organization.export_requested",
        targetType: "organization",
        targetId: principal.orgId,
        details: { exportId: result.export.id },
      });
      return status(202, presentExport(result.export));
    },
    {
      requireManager: true,
      detail: operation("Organization", "Export the organization's data", {
        description:
          "Queues a JSON export of everything the organization holds; secrets and key hashes are left out. It is usually ready within minutes: the person who asked gets an email. One export runs at a time (409 otherwise). The file, and the links to the original videos inside it, last `EXPORT_RETENTION_DAYS` (at most 7).",
      }),
      response: { 202: ExportResponse, 409: ErrorResponse, ...errors },
    },
  )
  .get(
    "/:id/download",
    async function downloadOrganizationDataExport({ principal, params, status }) {
      const url = await exportDownloadUrl(params.id, { orgId: principal.orgId });
      if (!url) return status(404, { error: NOT_READY });
      return { url };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Download an export", {
        description: "A link to a ready export's JSON file, valid for 15 minutes.",
      }),
      params: ExportIdParams,
      response: { 200: ExportDownloadResponse, 404: ErrorResponse, ...errors },
    },
  );

/** Exports of the signed-in person's own data (DATA-08): their profile, sign-in, sessions and memberships. */
export const accountExportController = new Elysia({
  prefix: "/me/exports",
  name: "account-export-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function listAccountDataExports({ principal, status }) {
      if (principal.userId === null) return status(403, { error: NO_USER });
      const rows = await listAccountExports(principal.userId);
      return { data: rows.map((row) => presentExport(row)) };
    },
    {
      requireSession: true,
      detail: operation("System", "List your data exports", {
        auth: "session",
        description: "The 20 most recent exports of your own data, newest first.",
      }),
      response: { 200: ExportListResponse, ...errors },
    },
  )
  .post(
    "/",
    async function requestAccountDataExport({ principal, status }) {
      if (principal.userId === null) return status(403, { error: NO_USER });
      const result = await requestAccountExport(principal.userId);
      if (!result.ok) return status(409, { error: result.error });
      return status(202, presentExport(result.export));
    },
    {
      requireSession: true,
      detail: operation("System", "Export your data", {
        auth: "session",
        description:
          "Queues a JSON export of your account: profile, sign-in methods, sessions, memberships, notification settings and the videos you uploaded. You get an email when it is ready. One export runs at a time (409 otherwise).",
      }),
      response: { 202: ExportResponse, 409: ErrorResponse, ...errors },
    },
  )
  .get(
    "/:id/download",
    async function downloadAccountDataExport({ principal, params, status }) {
      if (principal.userId === null) return status(403, { error: NO_USER });
      const url = await exportDownloadUrl(params.id, { userId: principal.userId });
      if (!url) return status(404, { error: NOT_READY });
      return { url };
    },
    {
      requireSession: true,
      detail: operation("System", "Download your data export", {
        auth: "session",
        description: "A link to a ready export's JSON file, valid for 15 minutes.",
      }),
      params: ExportIdParams,
      response: { 200: ExportDownloadResponse, 404: ErrorResponse, ...errors },
    },
  );
