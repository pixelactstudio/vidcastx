CREATE TABLE "organization_limits" (
	"org_id" text PRIMARY KEY NOT NULL,
	"max_concurrent_transcodes" integer,
	"max_live_streams" integer,
	"live_dvr_max_seconds" integer,
	"max_simulcast_targets" integer,
	"max_upload_bytes" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_limits" ADD CONSTRAINT "organization_limits_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;