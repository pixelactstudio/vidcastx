CREATE TYPE "public"."caption_kind" AS ENUM('subtitles', 'captions');--> statement-breakpoint
ALTER TABLE "caption_track" ADD COLUMN "kind" "caption_kind" DEFAULT 'subtitles' NOT NULL;--> statement-breakpoint
ALTER TABLE "caption_track" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "caption_track" ADD COLUMN "forced" boolean DEFAULT false NOT NULL;