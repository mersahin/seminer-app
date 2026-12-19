ALTER TABLE "registrations" ADD COLUMN "appointment_booked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN "appointment_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN "appointment_cancelled_at" timestamp with time zone;