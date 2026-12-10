CREATE TABLE "video_analytics_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"org_id" text NOT NULL,
	"day" date NOT NULL,
	"device" text NOT NULL,
	"referrer" text DEFAULT '' NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"unique_viewers" integer DEFAULT 0 NOT NULL,
	"watch_seconds" bigint DEFAULT 0 NOT NULL,
	"completions" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "watermark_text" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "watermark_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_text" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_position" text DEFAULT 'bottom-right' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_opacity" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "video_analytics_daily" ADD CONSTRAINT "video_analytics_daily_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_analytics_daily" ADD CONSTRAINT "video_analytics_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "video_analytics_daily_video_day_device_referrer_uidx" ON "video_analytics_daily" USING btree ("video_id","day","device","referrer");--> statement-breakpoint
CREATE INDEX "video_analytics_daily_orgId_day_idx" ON "video_analytics_daily" USING btree ("org_id","day");