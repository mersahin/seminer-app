ALTER TABLE "registrations" ADD COLUMN "invite_code" text;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN "invited_by_registration_id" uuid;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_invited_by_registration_id_registrations_id_fk" FOREIGN KEY ("invited_by_registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registrations_invited_by_idx" ON "registrations" USING btree ("invited_by_registration_id");--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_invite_code_unique" UNIQUE("invite_code");--> statement-breakpoint
UPDATE "registrations" SET "invite_code" = substr(md5("id"::text), 1, 10) WHERE "invite_code" IS NULL;