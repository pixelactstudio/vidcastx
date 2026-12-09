ALTER TABLE "live_session" ADD COLUMN "ingest_server_id" text;--> statement-breakpoint
ALTER TABLE "live_stream" ADD COLUMN "ingest_server_id" text;--> statement-breakpoint
CREATE INDEX "live_stream_ingestServerId_idx" ON "live_stream" USING btree ("ingest_server_id");