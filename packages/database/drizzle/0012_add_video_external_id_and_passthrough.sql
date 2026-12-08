ALTER TABLE "video" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "passthrough" text;--> statement-breakpoint
CREATE INDEX "video_orgId_externalId_idx" ON "video" USING btree ("org_id","external_id");--> statement-breakpoint
CREATE INDEX "video_orgId_createdAt_id_idx" ON "video" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);