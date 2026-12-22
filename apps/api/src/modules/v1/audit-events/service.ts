import type { ListCursor } from "@server/modules/v1/videos/list-cursor";
import type { SQL } from "@vidcastx/database";
import { encodeListCursor } from "@server/modules/v1/videos/list-cursor";

import { and, desc, eq, gte, inArray, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

export interface AuditEventFilters {
  action?: string;
  targetType?: string;
  targetId?: string;
  actorUserId?: string;
  since?: string;
  until?: string;
}

/** The most rows one CSV export holds; narrow the dates for more. */
export const AUDIT_EXPORT_LIMIT = 10_000;

const COLUMNS = {
  id: auditEvents.id,
  actorType: auditEvents.actorType,
  actorLabel: auditEvents.actorLabel,
  actorUserId: auditEvents.actorUserId,
  actorApiKeyId: auditEvents.actorApiKeyId,
  action: auditEvents.action,
  targetType: auditEvents.targetType,
  targetId: auditEvents.targetId,
  targetLabel: auditEvents.targetLabel,
  details: auditEvents.details,
  ipAddress: auditEvents.ipAddress,
  createdAt: auditEvents.createdAt,
};

type AuditEventRow = Awaited<ReturnType<typeof selectEvents>>[number];

function filtersOf(orgId: string, filters: AuditEventFilters): (SQL | undefined)[] {
  return [
    eq(auditEvents.orgId, orgId),
    filters.action ? eq(auditEvents.action, filters.action) : undefined,
    filters.targetType ? eq(auditEvents.targetType, filters.targetType) : undefined,
    filters.targetId ? eq(auditEvents.targetId, filters.targetId) : undefined,
    filters.actorUserId ? eq(auditEvents.actorUserId, filters.actorUserId) : undefined,
    filters.since ? gte(auditEvents.createdAt, new Date(filters.since)) : undefined,
    filters.until ? lt(auditEvents.createdAt, new Date(filters.until)) : undefined,
  ];
}

function selectEvents(where: (SQL | undefined)[], limit: number) {
  return db
    .select({ ...COLUMNS, cursorAt: sql<string>`${auditEvents.createdAt}::text` })
    .from(auditEvents)
    .where(and(...where))
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
    .limit(limit);
}

function present({ cursorAt: _cursorAt, ...event }: AuditEventRow) {
  return event;
}

/**
 * Names of the folders and videos the events' details mention by id, such as the folder a video
 * moved to. Those deleted since are absent.
 */
async function namesIn(orgId: string, events: AuditEventRow[]): Promise<Record<string, string>> {
  const values = new Set(events.flatMap((event) => Object.values(event.details)));
  const idsOf = (prefix: string) =>
    [...values].filter((value): value is string => typeof value === "string" && value.startsWith(prefix));
  const folderIds = idsOf("fld_");
  const videoIds = idsOf("vid_");
  const [folderRows, videoRows] = await Promise.all([
    folderIds.length > 0
      ? db
          .select({ id: folders.id, name: folders.name })
          .from(folders)
          .where(and(eq(folders.orgId, orgId), inArray(folders.id, folderIds)))
      : [],
    videoIds.length > 0
      ? db
          .select({ id: videos.id, name: videos.title })
          .from(videos)
          .where(and(eq(videos.orgId, orgId), inArray(videos.id, videoIds)))
      : [],
  ]);
  return Object.fromEntries([...folderRows, ...videoRows].map((row) => [row.id, row.name]));
}

/** A CSV field: quoted when it holds a comma, quote or line break; formula prefixes defused for spreadsheets. */
function csvField(value: string | null): string {
  if (value === null) return "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const CSV_HEADER = [
  "time",
  "actor_type",
  "actor",
  "action",
  "target_type",
  "target_id",
  "target",
  "details",
  "ip_address",
];

function csvRow(event: AuditEventRow): string {
  return [
    event.createdAt.toISOString(),
    event.actorType,
    event.actorLabel,
    event.action,
    event.targetType,
    event.targetId,
    event.targetLabel,
    Object.keys(event.details).length > 0 ? JSON.stringify(event.details) : null,
    event.ipAddress,
  ]
    .map((value) => csvField(value))
    .join(",");
}

export const AuditEventService = {
  /** One page of the organization's audit log, newest first (MKT-15). */
  async list(orgId: string, filters: AuditEventFilters, page: { limit: number; cursor?: ListCursor }) {
    const afterCursor = page.cursor
      ? sql`(${auditEvents.createdAt}, ${auditEvents.id}) < (${page.cursor.at}::timestamp, ${page.cursor.id})`
      : undefined;
    const rows = await selectEvents([...filtersOf(orgId, filters), afterCursor], page.limit + 1);
    const events = rows.slice(0, page.limit);
    const last = events.at(-1);
    return {
      events: events.map((row) => present(row)),
      names: await namesIn(orgId, events),
      nextCursor: rows.length > page.limit && last ? encodeListCursor({ at: last.cursorAt, id: last.id }) : null,
    };
  },

  /** The matching events as CSV, newest first, at most `AUDIT_EXPORT_LIMIT` rows. */
  async exportCsv(orgId: string, filters: AuditEventFilters): Promise<string> {
    const rows = await selectEvents(filtersOf(orgId, filters), AUDIT_EXPORT_LIMIT);
    return [CSV_HEADER.join(","), ...rows.map((row) => csvRow(row))].join("\r\n") + "\r\n";
  },
};
