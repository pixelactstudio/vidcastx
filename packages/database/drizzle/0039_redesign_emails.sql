CREATE TABLE "weekly_summary_run" (
	"org_id" text NOT NULL,
	"week_start" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_summary_run_org_id_week_start_pk" PRIMARY KEY("org_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "notification_preference" ADD COLUMN "review_requests" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preference" ADD COLUMN "weekly_summary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "weekly_summary_run" ADD CONSTRAINT "weekly_summary_run_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;