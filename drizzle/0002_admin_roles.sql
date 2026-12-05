ALTER TABLE "admin_users" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN IF NOT EXISTS "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamp with time zone;--> statement-breakpoint
UPDATE "admin_users" SET "role" = 'superadmin' WHERE "id" = (SELECT "id" FROM "admin_users" ORDER BY "created_at" LIMIT 1) AND NOT EXISTS (SELECT 1 FROM "admin_users" WHERE "role" = 'superadmin');
