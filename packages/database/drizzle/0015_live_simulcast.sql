CREATE TYPE "public"."live_session_end_reason" AS ENUM('disconnected', 'completed', 'disabled', 'deleted', 'error');--> statement-breakpoint
CREATE TYPE "public"."live_stream_mode" AS ENUM('standard', 'passthrough');--> statement-breakpoint
CREATE TYPE "public"."live_stream_status" AS ENUM('idle', 'connected', 'active', 'disconnected', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."simulcast_target_status" AS ENUM('idle', 'starting', 'live', 'retrying', 'failed');--> statement-breakpoint
CREATE TABLE "live_session" (
	"id" text PRIMARY KEY NOT NULL,
	"live_stream_id" text NOT NULL,
	"org_id" text NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"end_reason" "live_session_end_reason",
	"recording_video_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_stream" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"created_by" text,
	"name" text NOT NULL,
	"folder_id" text,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"playback_id" text NOT NULL,
	"playback_policy" text GENERATED ALWAYS AS (CASE WHEN "visibility" = 'public' THEN 'public' ELSE 'signed' END) STORED NOT NULL,
	"status" "live_stream_status" DEFAULT 'idle' NOT NULL,
	"mode" "live_stream_mode" DEFAULT 'standard' NOT NULL,
	"stream_key_hash" text NOT NULL,
	"reconnect_window_seconds" integer DEFAULT 60 NOT NULL,
	"recording_enabled" boolean DEFAULT true NOT NULL,
	"external_id" text,
	"passthrough" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "live_stream_playback_id_unique" UNIQUE("playback_id")
);
--> statement-breakpoint
CREATE TABLE "simulcast_target" (
	"id" text PRIMARY KEY NOT NULL,
	"live_stream_id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"stream_key_encrypted" text NOT NULL,
	"stream_key_hint" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status" "simulcast_target_status" DEFAULT 'idle' NOT NULL,
	"last_error" text,
	"status_changed_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "live_session" ADD CONSTRAINT "live_session_live_stream_id_live_stream_id_fk" FOREIGN KEY ("live_stream_id") REFERENCES "public"."live_stream"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_session" ADD CONSTRAINT "live_session_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_session" ADD CONSTRAINT "live_session_recording_video_id_video_id_fk" FOREIGN KEY ("recording_video_id") REFERENCES "public"."video"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_stream" ADD CONSTRAINT "live_stream_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_stream" ADD CONSTRAINT "live_stream_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_stream" ADD CONSTRAINT "live_stream_folder_id_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folder"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulcast_target" ADD CONSTRAINT "simulcast_target_live_stream_id_live_stream_id_fk" FOREIGN KEY ("live_stream_id") REFERENCES "public"."live_stream"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulcast_target" ADD CONSTRAINT "simulcast_target_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_session_streamId_startedAt_id_idx" ON "live_session" USING btree ("live_stream_id","started_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "live_session_open_uidx" ON "live_session" USING btree ("live_stream_id") WHERE "live_session"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "live_stream_orgId_idx" ON "live_stream" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "live_stream_status_idx" ON "live_stream" USING btree ("status");--> statement-breakpoint
CREATE INDEX "live_stream_orgId_externalId_idx" ON "live_stream" USING btree ("org_id","external_id");--> statement-breakpoint
CREATE INDEX "live_stream_orgId_createdAt_id_idx" ON "live_stream" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "simulcast_target_liveStreamId_createdAt_idx" ON "simulcast_target" USING btree ("live_stream_id","created_at");