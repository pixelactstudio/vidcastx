ALTER TABLE "invitation" ADD COLUMN "folder_ids" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "legal_hold_by" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "legal_hold_reason" text;--> statement-breakpoint
ALTER TABLE "ai_org_settings" ADD COLUMN "keywords" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "live_captions_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_legal_hold_by_user_id_fk" FOREIGN KEY ("legal_hold_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_legalHoldBy_idx" ON "video" USING btree ("legal_hold_by");