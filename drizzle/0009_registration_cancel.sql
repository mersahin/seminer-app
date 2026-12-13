ALTER TABLE "inbox_messages" ADD COLUMN IF NOT EXISTS "calendar_reply" text;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "cancel_source" text;