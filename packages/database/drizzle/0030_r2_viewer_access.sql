CREATE TABLE "video_viewer_settings" (
	"video_id" text PRIMARY KEY NOT NULL,
	"access" text DEFAULT 'token' NOT NULL,
	"password_hash" text,
	"watch_page_enabled" boolean,
	"embed_enabled" boolean,
	"embed_domains" text[],
	"ip_allow_list" text[],
	"ip_deny_list" text[],
	"calls_to_action" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "watch_page_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "embed_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "embed_domains" text[];--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "ip_allow_list" text[];--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "ip_deny_list" text[];--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "brand_player_color" text;--> statement-breakpoint
ALTER TABLE "video_viewer_settings" ADD CONSTRAINT "video_viewer_settings_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;