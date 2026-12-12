CREATE TABLE "playlist_item" (
	"id" text PRIMARY KEY NOT NULL,
	"playlist_id" text NOT NULL,
	"video_id" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playlist" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"playback_id" text NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "playlist_playback_id_unique" UNIQUE("playback_id")
);
--> statement-breakpoint
CREATE TABLE "video_review_event" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"video_id" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "viewer_progress" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"viewer_id" text NOT NULL,
	"org_id" text NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"watched_ranges" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"watched_seconds" double precision DEFAULT 0 NOT NULL,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "abuse_report" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"video_id" text NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"reporter_email" text,
	"reporter_hash" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolution" text,
	"resolved_by" text,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "audio_description" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "review_status" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "taken_down_at" timestamp;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "takedown_reason" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "taken_down_by" text;--> statement-breakpoint
ALTER TABLE "caption_track" ADD COLUMN "reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "caption_track" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "require_review" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "playlist_item" ADD CONSTRAINT "playlist_item_playlist_id_playlist_id_fk" FOREIGN KEY ("playlist_id") REFERENCES "public"."playlist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlist_item" ADD CONSTRAINT "playlist_item_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlist" ADD CONSTRAINT "playlist_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlist" ADD CONSTRAINT "playlist_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_review_event" ADD CONSTRAINT "video_review_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_review_event" ADD CONSTRAINT "video_review_event_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_review_event" ADD CONSTRAINT "video_review_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewer_progress" ADD CONSTRAINT "viewer_progress_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewer_progress" ADD CONSTRAINT "viewer_progress_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abuse_report" ADD CONSTRAINT "abuse_report_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abuse_report" ADD CONSTRAINT "abuse_report_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abuse_report" ADD CONSTRAINT "abuse_report_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "playlist_item_playlistId_videoId_idx" ON "playlist_item" USING btree ("playlist_id","video_id");--> statement-breakpoint
CREATE INDEX "playlist_item_playlistId_position_idx" ON "playlist_item" USING btree ("playlist_id","position");--> statement-breakpoint
CREATE INDEX "playlist_item_videoId_idx" ON "playlist_item" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "playlist_orgId_createdAt_idx" ON "playlist" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "playlist_createdBy_idx" ON "playlist" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "video_review_event_videoId_createdAt_idx" ON "video_review_event" USING btree ("video_id","created_at");--> statement-breakpoint
CREATE INDEX "video_review_event_orgId_idx" ON "video_review_event" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "video_review_event_actorId_idx" ON "video_review_event" USING btree ("actor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "viewer_progress_videoId_viewerId_idx" ON "viewer_progress" USING btree ("video_id","viewer_id");--> statement-breakpoint
CREATE INDEX "viewer_progress_orgId_viewerId_idx" ON "viewer_progress" USING btree ("org_id","viewer_id");--> statement-breakpoint
CREATE INDEX "viewer_progress_videoId_updatedAt_idx" ON "viewer_progress" USING btree ("video_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "abuse_report_orgId_status_createdAt_idx" ON "abuse_report" USING btree ("org_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "abuse_report_videoId_idx" ON "abuse_report" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "abuse_report_resolvedBy_idx" ON "abuse_report" USING btree ("resolved_by");--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_taken_down_by_user_id_fk" FOREIGN KEY ("taken_down_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caption_track" ADD CONSTRAINT "caption_track_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_tags_idx" ON "video" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "video_metadata_idx" ON "video" USING gin ("metadata" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "video_scheduledAt_idx" ON "video" USING btree ("scheduled_at") WHERE "video"."scheduled_at" IS NOT NULL;