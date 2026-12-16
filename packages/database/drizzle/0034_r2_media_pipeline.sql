CREATE TABLE "organization_limits" (
	"org_id" text PRIMARY KEY NOT NULL,
	"max_concurrent_transcodes" integer,
	"max_live_streams" integer,
	"live_dvr_max_seconds" integer,
	"max_simulcast_targets" integer,
	"max_upload_bytes" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audio_track" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"name" text NOT NULL,
	"language" text,
	"role" text DEFAULT 'alternate' NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"playlist_key" text,
	"upload_key" text,
	"channels" integer DEFAULT 2 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"error_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "static_rendition" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"storage_key" text,
	"byte_size" bigint,
	"width" integer,
	"height" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_hls_key" (
	"video_id" text PRIMARY KEY NOT NULL,
	"sealed_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "ready_at" timestamp;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "keep_source" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "source_deleted_at" timestamp;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "has_video" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "mp4_support" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "max_resolution" integer;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "extra_codecs" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "encrypted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "poster_time" double precision;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "clip_of_id" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "clip_start" double precision;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "clip_end" double precision;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "replaces_video_id" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "storage_id" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "source_retention_days" integer;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "default_mp4_support" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "max_resolution" integer;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "hevc_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "av1_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "hls_encryption" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_limits" ADD CONSTRAINT "organization_limits_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audio_track" ADD CONSTRAINT "audio_track_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "static_rendition" ADD CONSTRAINT "static_rendition_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_hls_key" ADD CONSTRAINT "video_hls_key_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audio_track_videoId_idx" ON "audio_track" USING btree ("video_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "static_rendition_videoId_name_uidx" ON "static_rendition" USING btree ("video_id","name");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_clip_of_id_video_id_fk" FOREIGN KEY ("clip_of_id") REFERENCES "public"."video"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_replaces_video_id_video_id_fk" FOREIGN KEY ("replaces_video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_replacesVideoId_idx" ON "video" USING btree ("replaces_video_id") WHERE "video"."replaces_video_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "video_source_retention_idx" ON "video" USING btree ("ready_at") WHERE "video"."status" = 'ready' AND "video"."source_deleted_at" IS NULL AND "video"."keep_source" = false;