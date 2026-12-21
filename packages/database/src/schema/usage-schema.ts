import { bigint, date, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";

/**
 * What one organization used on one day (UTC), for billing or capping it
 * (MKT-20). Rows stay when videos are deleted; they go with the organization.
 */
export const organizationUsageDaily = pgTable(
  "organization_usage_daily",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("oud")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    /** Bytes the organization kept in object storage at the day's last measurement; null when none ran. */
    storageBytes: bigint("storage_bytes", { mode: "number" }),
    /** Seconds of source video transcoded that day, counted once per finished transcode. */
    encodedSeconds: bigint("encoded_seconds", { mode: "number" }).notNull().default(0),
    /** Seconds of video played to viewers, as their players reported it. */
    deliveredSeconds: bigint("delivered_seconds", { mode: "number" }).notNull().default(0),
    /** Seconds of live sessions that ended that day, the part inside the day's month. */
    liveSeconds: bigint("live_seconds", { mode: "number" }).notNull().default(0),
    /** Views counted that day. */
    views: integer("views").notNull().default(0),
  },
  (table) => [uniqueIndex("organization_usage_daily_orgId_day_uidx").on(table.orgId, table.day)],
);
