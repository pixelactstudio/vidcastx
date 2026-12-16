CREATE TYPE "public"."caption_source" AS ENUM('generated', 'translated', 'uploaded');--> statement-breakpoint
CREATE TABLE "caption_track" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"language" text NOT NULL,
	"label" text NOT NULL,
	"source" "caption_source" NOT NULL,
	"storage_key" text NOT NULL,
	"byte_size" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "caption_track" ADD CONSTRAINT "caption_track_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "caption_track_videoId_language_uidx" ON "caption_track" USING btree ("video_id","language");--> statement-breakpoint
INSERT INTO "caption_track" ("id", "video_id", "language", "label", "source", "storage_key", "byte_size", "created_at", "updated_at")
SELECT 'cap_' || substr(md5(random()::text || "asset"."id"), 1, 21), "asset"."video_id", coalesce("asset"."language", 'en'),
	coalesce("asset"."label", 'Captions'), 'generated', "asset"."storage_key", "asset"."byte_size", "asset"."created_at", "asset"."updated_at"
FROM "asset"
-- Compared as text: 0011 adds the enum value, and a replay runs every migration in one transaction,
-- where Postgres refuses a value added earlier in that same transaction.
WHERE "asset"."type"::text = 'captions'
ON CONFLICT ("video_id", "language") DO NOTHING;--> statement-breakpoint
DELETE FROM "asset" WHERE "type"::text = 'captions';
