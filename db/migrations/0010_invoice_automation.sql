ALTER TABLE "project_instalments" ADD COLUMN "invoiced_cents" integer;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "auto_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "seller_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "customer_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "legal_notes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "replaces_quote_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_replaces_quote_id_quotes_id_fk" FOREIGN KEY ("replaces_quote_id") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;