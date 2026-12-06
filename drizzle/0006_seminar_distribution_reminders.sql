ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "whatsapp_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "distribution_mode" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "pool_fallback_url" text;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "waiting_email_after_min" integer DEFAULT 10;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "missed_email_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "whatsapp_channel_url" text;