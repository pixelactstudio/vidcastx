CREATE TABLE "analytics_annotation" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"video_id" text,
	"day" date NOT NULL,
	"label" text NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_country_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"org_id" text NOT NULL,
	"day" date NOT NULL,
	"country" text NOT NULL,
	"views" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_retention_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"day" date NOT NULL,
	"bucket" integer NOT NULL,
	"viewers" integer DEFAULT 0 NOT NULL,
	"rewatchers" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "encoding_preset" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "transcode_info" jsonb;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "custom_poster" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "ready_notify_user_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "encoding_preset" text;--> statement-breakpoint
ALTER TABLE "video_playback_id" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "analytics_annotation" ADD CONSTRAINT "analytics_annotation_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_annotation" ADD CONSTRAINT "analytics_annotation_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_annotation" ADD CONSTRAINT "analytics_annotation_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_country_daily" ADD CONSTRAINT "video_country_daily_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_country_daily" ADD CONSTRAINT "video_country_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_retention_daily" ADD CONSTRAINT "video_retention_daily_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analytics_annotation_orgId_day_idx" ON "analytics_annotation" USING btree ("org_id","day");--> statement-breakpoint
CREATE INDEX "analytics_annotation_videoId_idx" ON "analytics_annotation" USING btree ("video_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_country_daily_video_day_country_uidx" ON "video_country_daily" USING btree ("video_id","day","country");--> statement-breakpoint
CREATE INDEX "video_country_daily_orgId_day_idx" ON "video_country_daily" USING btree ("org_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "video_retention_daily_video_day_bucket_uidx" ON "video_retention_daily" USING btree ("video_id","day","bucket");