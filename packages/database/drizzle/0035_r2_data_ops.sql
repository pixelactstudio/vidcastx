CREATE TABLE "notification_preference" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"video_failed" boolean DEFAULT true NOT NULL,
	"video_ready" boolean DEFAULT false NOT NULL,
	"recording_ready" boolean DEFAULT true NOT NULL,
	"member_joined" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_export" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text,
	"requested_by" text,
	"kind" text NOT NULL,
	"query" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"storage_key" text,
	"byte_size" bigint,
	"video_count" integer,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp,
	"expires_at" timestamp
);
--> statement-breakpoint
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
CREATE TABLE "organization_usage_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"day" date NOT NULL,
	"storage_bytes" bigint,
	"encoded_seconds" bigint DEFAULT 0 NOT NULL,
	"delivered_seconds" bigint DEFAULT 0 NOT NULL,
	"views" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lti_platform" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"issuer" text NOT NULL,
	"client_id" text NOT NULL,
	"deployment_id" text,
	"auth_login_url" text NOT NULL,
	"jwks_url" text NOT NULL,
	"tool_public_key" text NOT NULL,
	"tool_private_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "legal_hold_at" timestamp;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "watermark_text" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "watermark_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "video_retention_days" integer;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "legal_hold_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_text" text;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_position" text DEFAULT 'bottom-right' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watermark_opacity" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preference" ADD CONSTRAINT "notification_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_export" ADD CONSTRAINT "data_export_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_export" ADD CONSTRAINT "data_export_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_analytics_daily" ADD CONSTRAINT "video_analytics_daily_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_analytics_daily" ADD CONSTRAINT "video_analytics_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_usage_daily" ADD CONSTRAINT "organization_usage_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_platform" ADD CONSTRAINT "lti_platform_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preference_userId_uidx" ON "notification_preference" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "data_export_status_createdAt_idx" ON "data_export" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "data_export_orgId_createdAt_idx" ON "data_export" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "data_export_requestedBy_createdAt_idx" ON "data_export" USING btree ("requested_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "data_export_expiresAt_idx" ON "data_export" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "video_analytics_daily_video_day_device_referrer_uidx" ON "video_analytics_daily" USING btree ("video_id","day","device","referrer");--> statement-breakpoint
CREATE INDEX "video_analytics_daily_orgId_day_idx" ON "video_analytics_daily" USING btree ("org_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_usage_daily_orgId_day_uidx" ON "organization_usage_daily" USING btree ("org_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "lti_platform_issuer_clientId_uidx" ON "lti_platform" USING btree ("issuer","client_id");--> statement-breakpoint
CREATE INDEX "lti_platform_orgId_idx" ON "lti_platform" USING btree ("org_id");