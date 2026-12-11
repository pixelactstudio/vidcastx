import { relations } from "drizzle-orm";
import { boolean, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { user } from "./auth-schema";

/**
 * Which product emails one person gets (CFGO-11). No row means every
 * default below. The settings are the person's own and apply in every
 * organization they belong to.
 */
export const notificationPreferences = pgTable(
  "notification_preference",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("npr")),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** A video they uploaded failed to process. */
    videoFailed: boolean("video_failed").notNull().default(true),
    /** A video they uploaded is ready to play. Off by default: most uploads succeed. */
    videoReady: boolean("video_ready").notNull().default(false),
    /** The recording of a live stream they created is ready, or failed. */
    recordingReady: boolean("recording_ready").notNull().default(true),
    /** Someone joined an organization they own or administer. */
    memberJoined: boolean("member_joined").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("notification_preference_userId_uidx").on(table.userId)],
);

export const notificationPreferencesRelations = relations(notificationPreferences, ({ one }) => ({
  user: one(user, { fields: [notificationPreferences.userId], references: [user.id] }),
}));
