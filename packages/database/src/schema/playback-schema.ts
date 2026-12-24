import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { PLAYBACK_POLICIES, videos } from "./video-schema";

/** Algorithms a playback signing key can have; RS256 is what Mux and most JWT libraries sign with. */
export const SIGNING_KEY_ALGORITHMS = ["RS256"] as const;

/**
 * An organization's playback signing key (API-09, MKT-31). The organization's servers hold the
 * private key, shown once on creation, and sign playback tokens themselves; the API keeps only the
 * public key and checks tokens whose `kid` header names this key. Several keys can be active at once,
 * which is how a key is rotated: create the new one, move the servers over, revoke the old one.
 */
export const playbackSigningKeys = pgTable(
  "playback_signing_key",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("skey")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    algorithm: text("algorithm", { enum: SIGNING_KEY_ALGORITHMS }).notNull().default("RS256"),
    /** The public key, SPKI PEM. The private key is never stored. */
    publicKey: text("public_key").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Written at most once a minute, when a token signed with the key plays. */
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("playback_signing_key_orgId_idx").on(table.orgId)],
);

/**
 * A video's extra playback IDs (MKT-30), each with its own policy: one video can play publicly under
 * one ID and only with a token under another, and a leaked ID can be revoked without touching the
 * others. The video's own `playbackId` stays its default ID, with the policy its visibility sets.
 * Revoked IDs keep their row so they are never handed out again.
 */
export const videoPlaybackIds = pgTable(
  "video_playback_id",
  {
    /** The playback ID itself, as playback URLs carry it. */
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("pb")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    policy: text("policy", { enum: PLAYBACK_POLICIES }).notNull(),
    /** Where the ID is used, to tell IDs apart. */
    label: text("label"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    revokedAt: timestamp("revoked_at"),
  },
  (table) => [index("video_playback_id_videoId_idx").on(table.videoId)],
);

/**
 * A signed share link (WEB-31): a playback token minted for someone outside the organization, kept
 * so it can be listed and revoked before it expires. The token's `jti` is this row's ID; playback
 * refuses a token whose share link is revoked.
 */
export const shareLinks = pgTable(
  "share_link",
  {
    /** Also the `jti` of the link's token. */
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("shl")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** The playback ID the token plays (the video's default ID, or one of its extra ones). */
    playbackId: text("playback_id").notNull(),
    /** Who the link was made for, as the person who made it wrote it. */
    label: text("label"),
    expiresAt: timestamp("expires_at").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("share_link_videoId_idx").on(table.videoId)],
);
