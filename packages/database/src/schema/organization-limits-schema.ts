import { relations } from "drizzle-orm";
import { bigint, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { organization } from "./auth-schema";

/**
 * One organization's media limits, set by an instance administrator. Every
 * column is an override: null uses the install-wide value (an env var), so
 * a shared instance can give one organization more transcodes, live
 * streams, DVR, simulcast targets or upload size than another. No row at
 * all means no overrides.
 */
export const organizationLimits = pgTable("organization_limits", {
  orgId: text("org_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),

  /** Transcodes active (dispatched or processing) at once. Null: `MAX_TRANSCODES_PER_ORG`. */
  maxConcurrentTranscodes: integer("max_concurrent_transcodes"),
  /** Live streams the organization may have. Null: `LIVE_MAX_STREAMS_PER_ORG`. */
  maxLiveStreams: integer("max_live_streams"),
  /** Longest DVR window a live stream may set, in seconds. Null: `LIVE_DVR_MAX_SECONDS`. */
  liveDvrMaxSeconds: integer("live_dvr_max_seconds"),
  /** Simulcast targets one live stream may have. Null: `LIVE_MAX_SIMULCAST_TARGETS`. */
  maxSimulcastTargets: integer("max_simulcast_targets"),
  /** Largest upload, in bytes. Null: `UPLOAD_MAX_BYTES`. */
  maxUploadBytes: bigint("max_upload_bytes", { mode: "number" }),
  /** Storage quota in bytes, 0 for none (MKT-20). Null: `STORAGE_QUOTA_BYTES_PER_ORG`. */
  maxStorageBytes: bigint("max_storage_bytes", { mode: "number" }),
  /** Minutes of video transcoded per calendar month (UTC), 0 for none. Null: `ENCODING_QUOTA_MINUTES_PER_ORG`. */
  maxEncodedMinutesPerMonth: integer("max_encoded_minutes_per_month"),
  /** Hours of live streaming per calendar month (UTC), 0 for none. Null: `LIVE_QUOTA_HOURS_PER_ORG`. */
  maxLiveHoursPerMonth: integer("max_live_hours_per_month"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const organizationLimitsRelations = relations(organizationLimits, ({ one }) => ({
  organization: one(organization, {
    fields: [organizationLimits.orgId],
    references: [organization.id],
  }),
}));
