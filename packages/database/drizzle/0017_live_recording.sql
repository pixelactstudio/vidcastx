ALTER TABLE "live_session" ADD COLUMN "recording_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "live_session" ADD COLUMN "connections" integer DEFAULT 1 NOT NULL;