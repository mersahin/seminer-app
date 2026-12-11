ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "contact_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "booking_keep_minutes" integer DEFAULT 1440 NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "email_templates" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "reminder_steps" jsonb;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "email_templates" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "whatsapp_channel_url" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "reminder_steps" jsonb;