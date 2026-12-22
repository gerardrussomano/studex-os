ALTER TYPE "public"."payment_method" ADD VALUE 'bizum' BEFORE 'other';--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "reminders_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_invoices" ADD COLUMN "anchor_day" smallint DEFAULT 1 NOT NULL;