ALTER TABLE "video" ADD COLUMN "ai_enabled" boolean;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "ai_language" text;--> statement-breakpoint
ALTER TABLE "transcript_embedding" ADD COLUMN "org_id" text;--> statement-breakpoint
ALTER TABLE "transcript_embedding" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD COLUMN "last_response_body" text;--> statement-breakpoint
ALTER TABLE "webhook" ADD COLUMN "previous_secret" text;--> statement-breakpoint
ALTER TABLE "webhook" ADD COLUMN "previous_secret_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "webhook" ADD COLUMN "consecutive_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook" ADD COLUMN "failing_since" timestamp;--> statement-breakpoint
ALTER TABLE "webhook" ADD COLUMN "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "transcript_embedding" ADD CONSTRAINT "transcript_embedding_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_inviterId_idx" ON "invitation" USING btree ("inviter_id");--> statement-breakpoint
CREATE INDEX "invitation_expiresAt_idx" ON "invitation" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "session_expiresAt_idx" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "verification_expiresAt_idx" ON "verification" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "video_uploaderId_idx" ON "video" USING btree ("uploader_id");--> statement-breakpoint
CREATE INDEX "video_text_search_idx" ON "video" USING gin (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("description", '')));--> statement-breakpoint
CREATE INDEX "ai_job_videoId_idx" ON "ai_job" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "ai_job_orgId_idx" ON "ai_job" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "ai_job_outputAssetId_idx" ON "ai_job" USING btree ("output_asset_id");--> statement-breakpoint
CREATE INDEX "ai_job_status_updatedAt_idx" ON "ai_job" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "embedding_orgId_model_idx" ON "transcript_embedding" USING btree ("org_id","model");--> statement-breakpoint
CREATE INDEX "transcript_content_search_idx" ON "transcript" USING gin (to_tsvector('simple', "content"));--> statement-breakpoint
CREATE INDEX "folder_createdById_idx" ON "folder" USING btree ("created_by_id");--> statement-breakpoint
CREATE INDEX "api_key_createdBy_idx" ON "api_key" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "webhook_delivery_eventId_idx" ON "webhook_delivery" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "webhook_delivery_status_createdAt_idx" ON "webhook_delivery" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "upload_videoId_idx" ON "upload" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "live_session_recordingVideoId_idx" ON "live_session" USING btree ("recording_video_id");--> statement-breakpoint
CREATE INDEX "live_stream_folderId_idx" ON "live_stream" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "live_stream_createdBy_idx" ON "live_stream" USING btree ("created_by");