import { accessControl } from "@server/auth";
import { decodeListCursor } from "@server/modules/v1/videos/list-cursor";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  AuditEventExportQuery,
  AuditEventListQuery,
  AuditEventListResponse,
  CsvResponse,
  ErrorResponse,
} from "./model";
import { AUDIT_EXPORT_LIMIT, AuditEventService } from "./service";

/**
 * The organization's audit log (MKT-15): who changed members, keys,
 * settings, videos, webhooks and live streams, when and from where. Owners
 * and admins read it, from a session or an API key.
 */
export const auditEventController = new Elysia({
  prefix: "/audit-events",
  name: "audit-event-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/",
    async function listAuditEvents({ query, principal, status }) {
      const cursor = query.cursor === undefined ? undefined : decodeListCursor(query.cursor, "aud");
      if (cursor === null) return status(400, { error: "Invalid cursor" });
      const { limit, cursor: _cursor, ...filters } = query;
      return AuditEventService.list(principal.orgId, filters, { limit: limit ?? 50, cursor });
    },
    {
      requireManager: true,
      detail: operation("Audit", "List audit events", {
        description:
          "Newest first. Filter by `action`, `targetType`, `targetId`, `actorUserId`, `since` (inclusive) and `until` (exclusive). Pass the previous response's `nextCursor` as `cursor` for the next page. Events are kept for `RETENTION_AUDIT_EVENT_DAYS` days.",
      }),
      query: AuditEventListQuery,
      response: { 200: AuditEventListResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .get(
    "/export",
    async function exportAuditEvents({ query, principal, set }) {
      const csv = await AuditEventService.exportCsv(principal.orgId, query);
      set.headers["content-type"] = "text/csv; charset=utf-8";
      set.headers["content-disposition"] = 'attachment; filename="audit-log.csv"';
      return csv;
    },
    {
      requireManager: true,
      detail: operation("Audit", "Export audit events as CSV", {
        description: `The same filters as the list, as a CSV file, newest first. At most ${String(AUDIT_EXPORT_LIMIT)} rows: narrow \`since\` and \`until\` for more.`,
      }),
      query: AuditEventExportQuery,
      response: { 200: CsvResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
