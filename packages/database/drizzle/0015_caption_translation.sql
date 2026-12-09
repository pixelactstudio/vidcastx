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
CREATE UNIQUE INDEX "caption_track_videoId_language_uidx" ON "caption_track" USING btree ("video_id","language");