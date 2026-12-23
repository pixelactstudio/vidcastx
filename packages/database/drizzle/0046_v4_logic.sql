DROP INDEX "video_orgId_createdAt_id_idx";--> statement-breakpoint
DROP INDEX "video_orgId_status_createdAt_id_idx";--> statement-breakpoint
DROP INDEX "upload_orgId_createdAt_id_idx";--> statement-breakpoint
DROP INDEX "live_session_streamId_startedAt_id_idx";--> statement-breakpoint
DROP INDEX "live_stream_orgId_createdAt_id_idx";--> statement-breakpoint
DROP INDEX "playlist_orgId_createdAt_idx";--> statement-breakpoint
DROP INDEX "viewer_progress_videoId_updatedAt_idx";--> statement-breakpoint
DROP INDEX "abuse_report_orgId_status_createdAt_idx";--> statement-breakpoint
DROP INDEX "data_export_orgId_createdAt_idx";--> statement-breakpoint
DROP INDEX "data_export_requestedBy_createdAt_idx";--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "replacement_filename" text;--> statement-breakpoint
CREATE INDEX "video_orgId_createdAt_id_idx" ON "video" USING btree ("org_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "video_orgId_status_createdAt_id_idx" ON "video" USING btree ("org_id","status","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "upload_orgId_createdAt_id_idx" ON "upload" USING btree ("org_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "live_session_streamId_startedAt_id_idx" ON "live_session" USING btree ("live_stream_id","started_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "live_stream_orgId_createdAt_id_idx" ON "live_stream" USING btree ("org_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "playlist_orgId_createdAt_idx" ON "playlist" USING btree ("org_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "viewer_progress_videoId_updatedAt_idx" ON "viewer_progress" USING btree ("video_id","updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "abuse_report_orgId_status_createdAt_idx" ON "abuse_report" USING btree ("org_id","status","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "data_export_orgId_createdAt_idx" ON "data_export" USING btree ("org_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "data_export_requestedBy_createdAt_idx" ON "data_export" USING btree ("requested_by","created_at" DESC NULLS FIRST);