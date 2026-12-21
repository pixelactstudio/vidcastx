ALTER TABLE "session" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "organization_limits" ADD COLUMN "max_live_hours_per_month" integer;--> statement-breakpoint
ALTER TABLE "organization_usage_daily" ADD COLUMN "live_seconds" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lti_platform" ADD COLUMN "last_launch_at" timestamp;