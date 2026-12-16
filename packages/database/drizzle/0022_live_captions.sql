ALTER TABLE "live_stream" ADD COLUMN "live_captions" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "live_stream" ADD COLUMN "live_captions_language" text DEFAULT 'en' NOT NULL;