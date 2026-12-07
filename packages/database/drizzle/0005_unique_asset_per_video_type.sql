-- Retried transcodes used to insert the same asset twice. Keep the newest row
-- per (video, type) so the unique index can be created on existing data.
DELETE FROM "asset" a
USING "asset" newer
WHERE a."video_id" = newer."video_id"
  AND a."type" = newer."type"
  AND (a."created_at", a."id") < (newer."created_at", newer."id");
--> statement-breakpoint
CREATE UNIQUE INDEX "asset_videoId_type_uidx" ON "asset" USING btree ("video_id","type");
