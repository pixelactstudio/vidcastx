import { t } from "elysia";

/** One audit record. An explicit allowlist: the organization ID stays internal. */
export const AuditEventResponse = t.Object({
  id: t.String(),
  actorType: t.Union([t.Literal("user"), t.Literal("api_key"), t.Literal("instance_admin"), t.Literal("system")]),
  actorLabel: t.String({ description: "Name and email, or the API key's name and prefix, at the time" }),
  actorUserId: t.Nullable(t.String()),
  actorApiKeyId: t.Nullable(t.String()),
  action: t.String({ description: "Dotted verb, such as `member.role_changed` or `video.visibility_changed`" }),
  targetType: t.String(),
  targetId: t.Nullable(t.String()),
  targetLabel: t.Nullable(t.String()),
  details: t.Record(t.String(), t.Union([t.String(), t.Number(), t.Boolean(), t.Null()])),
  ipAddress: t.Nullable(t.String()),
  createdAt: t.Date(),
});

const Filters = {
  action: t.Optional(
    t.String({ minLength: 1, maxLength: 100, description: "Exact action, such as `api_key.created`" }),
  ),
  targetType: t.Optional(
    t.String({ minLength: 1, maxLength: 50, description: "Such as `member`, `video`, `webhook`" }),
  ),
  targetId: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  actorUserId: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  since: t.Optional(t.String({ format: "date-time", description: "Only events at or after this time (ISO 8601)" })),
  until: t.Optional(t.String({ format: "date-time", description: "Only events before this time (ISO 8601)" })),
};

export const AuditEventListQuery = t.Object({
  ...Filters,
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 50 })),
  cursor: t.Optional(t.String({ minLength: 1, description: "`nextCursor` from the previous page." })),
});

export const AuditEventExportQuery = t.Object(Filters);

export const AuditEventListResponse = t.Object({
  events: t.Array(AuditEventResponse),
  names: t.Record(t.String(), t.String(), {
    description: "Names of the folders and videos the events' `details` mention, by id; deleted ones are absent",
  }),
  nextCursor: t.Nullable(t.String({ description: "Pass as `cursor` for the next page; null on the last page." })),
});

export const CsvResponse = t.String({ description: "CSV, one event per row, newest first" });

export const ErrorResponse = t.Object({ error: t.String() });
