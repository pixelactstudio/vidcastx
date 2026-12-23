import { relations } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { visibilityEnum, videos } from "./video-schema";

/**
 * An ordered list of videos (MKT-25): a course's lessons, a training series, a showcase. A public
 * playlist has a page and an embed at its playback ID that list its public videos with an up-next rail.
 */
export const playlists = pgTable(
  "playlist",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("pl")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    /** `public`: the page and embed at `playbackId` work for anyone. `private`: only the team sees it. */
    visibility: visibilityEnum("visibility").default("private").notNull(),
    /** Public, unguessable handle of the playlist's page and embed (never the playlist ID). */
    playbackId: text("playback_id")
      .notNull()
      .unique()
      .$defaultFn(() => generateId("plb")),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("playlist_orgId_createdAt_idx").on(table.orgId, table.createdAt.desc().nullsFirst()),
    index("playlist_createdBy_idx").on(table.createdBy),
  ],
);

/** One video's place in a playlist. A video appears at most once per playlist. */
export const playlistItems = pgTable(
  "playlist_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("pli")),
    playlistId: text("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** 0-based order in the playlist. */
    position: integer("position").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("playlist_item_playlistId_videoId_idx").on(table.playlistId, table.videoId),
    index("playlist_item_playlistId_position_idx").on(table.playlistId, table.position),
    index("playlist_item_videoId_idx").on(table.videoId),
  ],
);

export const playlistsRelations = relations(playlists, ({ one, many }) => ({
  organization: one(organization, { fields: [playlists.orgId], references: [organization.id] }),
  items: many(playlistItems),
}));

export const playlistItemsRelations = relations(playlistItems, ({ one }) => ({
  playlist: one(playlists, { fields: [playlistItems.playlistId], references: [playlists.id] }),
  video: one(videos, { fields: [playlistItems.videoId], references: [videos.id] }),
}));
