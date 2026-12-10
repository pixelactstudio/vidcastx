CREATE TABLE "notification_preference" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"video_failed" boolean DEFAULT true NOT NULL,
	"video_ready" boolean DEFAULT false NOT NULL,
	"recording_ready" boolean DEFAULT true NOT NULL,
	"member_joined" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_export" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text,
	"requested_by" text,
	"kind" text NOT NULL,
	"query" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"storage_key" text,
	"byte_size" bigint,
	"video_count" integer,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp,
	"expires_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "legal_hold_at" timestamp;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "video_retention_days" integer;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "legal_hold_at" timestamp;--> statement-breakpoint
ALTER TABLE "notification_preference" ADD CONSTRAINT "notification_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_export" ADD CONSTRAINT "data_export_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_export" ADD CONSTRAINT "data_export_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preference_userId_uidx" ON "notification_preference" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "data_export_status_createdAt_idx" ON "data_export" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "data_export_orgId_createdAt_idx" ON "data_export" USING btree ("org_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "data_export_requestedBy_createdAt_idx" ON "data_export" USING btree ("requested_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "data_export_expiresAt_idx" ON "data_export" USING btree ("expires_at");