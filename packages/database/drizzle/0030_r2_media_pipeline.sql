ALTER TABLE "video" ADD COLUMN "ready_at" timestamp;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "keep_source" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "source_deleted_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "source_retention_days" integer;--> statement-breakpoint
CREATE INDEX "video_source_retention_idx" ON "video" USING btree ("ready_at") WHERE "video"."status" = 'ready' AND "video"."source_deleted_at" IS NULL AND "video"."keep_source" = false;