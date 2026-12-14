ALTER TABLE "seminars" ALTER COLUMN "booking_keep_minutes" SET DEFAULT 1800;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "after_redirect" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "after_redirect" text;