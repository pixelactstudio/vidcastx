CREATE TABLE "organization_settings" (
	"org_id" text PRIMARY KEY NOT NULL,
	"default_visibility" "visibility" DEFAULT 'private' NOT NULL,
	"default_folder_id" text,
	"ai_enabled" boolean DEFAULT true NOT NULL,
	"ai_captions" boolean DEFAULT true NOT NULL,
	"ai_chapters" boolean DEFAULT true NOT NULL,
	"ai_summary" boolean DEFAULT true NOT NULL,
	"ai_translation" boolean DEFAULT true NOT NULL,
	"caption_languages" text[],
	"trash_retention_days" integer,
	"playback_token_ttl_seconds" integer,
	"live_latency" "live_stream_latency" DEFAULT 'standard' NOT NULL,
	"live_dvr_window_seconds" integer DEFAULT 0 NOT NULL,
	"live_recording_enabled" boolean DEFAULT true NOT NULL,
	"live_reconnect_window_seconds" integer DEFAULT 60 NOT NULL,
	"live_recording_visibility" "visibility",
	"brand_name" text,
	"brand_accent_color" text,
	"brand_logo_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_default_folder_id_folder_id_fk" FOREIGN KEY ("default_folder_id") REFERENCES "public"."folder"("id") ON DELETE set null ON UPDATE no action;