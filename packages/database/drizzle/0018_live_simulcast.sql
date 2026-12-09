CREATE TYPE "public"."simulcast_target_status" AS ENUM('idle', 'starting', 'live', 'retrying', 'failed');--> statement-breakpoint
CREATE TABLE "simulcast_target" (
	"id" text PRIMARY KEY NOT NULL,
	"live_stream_id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"stream_key_encrypted" text NOT NULL,
	"stream_key_hint" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status" "simulcast_target_status" DEFAULT 'idle' NOT NULL,
	"last_error" text,
	"status_changed_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "simulcast_target" ADD CONSTRAINT "simulcast_target_live_stream_id_live_stream_id_fk" FOREIGN KEY ("live_stream_id") REFERENCES "public"."live_stream"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulcast_target" ADD CONSTRAINT "simulcast_target_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "simulcast_target_liveStreamId_createdAt_idx" ON "simulcast_target" USING btree ("live_stream_id","created_at");