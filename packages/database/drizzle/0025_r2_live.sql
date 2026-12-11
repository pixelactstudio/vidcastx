ALTER TABLE "live_session" ADD COLUMN "end_message" text;--> statement-breakpoint
ALTER TABLE "live_stream" ADD COLUMN "status_changed_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "live_stream" ADD COLUMN "recording_visibility" "visibility";--> statement-breakpoint
ALTER TABLE "simulcast_target" ADD COLUMN "reconnects" integer DEFAULT 0 NOT NULL;