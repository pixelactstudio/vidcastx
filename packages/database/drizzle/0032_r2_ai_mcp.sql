-- The position of an ai_job_type value does not matter: nothing sorts or compares job types.
-- squawk-ignore require-enum-value-ordering
ALTER TYPE "public"."ai_job_type" ADD VALUE 'generate_tags';--> statement-breakpoint
-- squawk-ignore require-enum-value-ordering
ALTER TYPE "public"."ai_job_type" ADD VALUE 'extract';--> statement-breakpoint
CREATE TABLE "ai_org_settings" (
	"org_id" text PRIMARY KEY NOT NULL,
	"tags_enabled" boolean DEFAULT false NOT NULL,
	"instructions" text,
	"extraction_prompt" text,
	"extraction_schema" jsonb,
	"monthly_minutes_limit" integer,
	"monthly_cost_limit_cents" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"video_id" text,
	"stage" text NOT NULL,
	"provider" text NOT NULL,
	"model" text,
	"audio_seconds" integer DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_micros" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_ai_output" (
	"video_id" text PRIMARY KEY NOT NULL,
	"tags" jsonb,
	"tags_model" text,
	"tags_updated_at" timestamp,
	"extraction" jsonb,
	"extraction_model" text,
	"extraction_updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_job" ADD COLUMN "output_tokens" integer;--> statement-breakpoint
ALTER TABLE "ai_job" ADD COLUMN "audio_seconds" integer;--> statement-breakpoint
ALTER TABLE "ai_job" ADD COLUMN "cost_micros" bigint;--> statement-breakpoint
ALTER TABLE "ai_org_settings" ADD CONSTRAINT "ai_org_settings_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_ai_output" ADD CONSTRAINT "video_ai_output_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_orgId_createdAt_idx" ON "ai_usage" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_videoId_idx" ON "ai_usage" USING btree ("video_id");