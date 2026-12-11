ALTER TABLE "organization_limits" ADD COLUMN "max_storage_bytes" bigint;--> statement-breakpoint
ALTER TABLE "organization_limits" ADD COLUMN "max_encoded_minutes_per_month" integer;