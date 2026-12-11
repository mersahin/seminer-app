CREATE TABLE IF NOT EXISTS "email_preferences" (
	"tenant_id" uuid NOT NULL,
	"email_normalized" text NOT NULL,
	"unsubscribed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_preferences_tenant_id_email_normalized_pk" PRIMARY KEY("tenant_id","email_normalized")
);
--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN IF NOT EXISTS "to_email" text;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN IF NOT EXISTS "subject" text;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN IF NOT EXISTS "body_html" text;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "contact_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "booking_keep_minutes" integer DEFAULT 1440 NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "email_templates" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "seminars" ADD COLUMN IF NOT EXISTS "reminder_steps" jsonb;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "email_templates" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "whatsapp_channel_url" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "reminder_steps" jsonb;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "email_preferences" ADD CONSTRAINT "email_preferences_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;