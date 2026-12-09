CREATE TYPE "public"."live_stream_latency" AS ENUM('standard', 'low');--> statement-breakpoint
ALTER TABLE "live_session" ADD COLUMN "latency" "live_stream_latency" DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "live_stream" ADD COLUMN "latency" "live_stream_latency" DEFAULT 'standard' NOT NULL;