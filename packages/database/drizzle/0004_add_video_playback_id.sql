-- Existing videos get a random playback ID before the column becomes NOT NULL.
-- New rows get a nanoid `pb_` ID from the application.
ALTER TABLE "video" ADD COLUMN "playback_id" text;--> statement-breakpoint
UPDATE "video" SET "playback_id" = 'pb_' || substr(md5(random()::text || "id" || clock_timestamp()::text), 1, 21) WHERE "playback_id" IS NULL;--> statement-breakpoint
ALTER TABLE "video" ALTER COLUMN "playback_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "playback_policy" text GENERATED ALWAYS AS (CASE WHEN "visibility" = 'public' THEN 'public' ELSE 'signed' END) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_playback_id_unique" UNIQUE("playback_id");
