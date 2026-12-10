CREATE TABLE "organization_usage_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"day" date NOT NULL,
	"storage_bytes" bigint,
	"encoded_seconds" bigint DEFAULT 0 NOT NULL,
	"delivered_seconds" bigint DEFAULT 0 NOT NULL,
	"views" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_usage_daily" ADD CONSTRAINT "organization_usage_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organization_usage_daily_orgId_day_uidx" ON "organization_usage_daily" USING btree ("org_id","day");