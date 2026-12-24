CREATE TYPE "public"."upload_status" AS ENUM('waiting', 'completed', 'cancelled', 'timed_out', 'errored');--> statement-breakpoint
CREATE TABLE "upload" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"video_id" text,
	"token_hash" text NOT NULL,
	"status" "upload_status" DEFAULT 'waiting' NOT NULL,
	"cors_origin" text NOT NULL,
	"timeout_seconds" integer NOT NULL,
	"expires_at" timestamp NOT NULL,
	"multipart_upload_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "upload_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "upload_orgId_createdAt_id_idx" ON "upload" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "upload_status_expiresAt_idx" ON "upload" USING btree ("status","expires_at");