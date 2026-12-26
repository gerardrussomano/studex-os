CREATE TYPE "public"."terms_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."quote_flow" AS ENUM('simple', 'contract');--> statement-breakpoint
CREATE TYPE "public"."signer_role" AS ENUM('student', 'guardian', 'studex');--> statement-breakpoint
ALTER TYPE "public"."quote_status" ADD VALUE 'viewed' BEFORE 'accepted';--> statement-breakpoint
ALTER TYPE "public"."quote_status" ADD VALUE 'partially_signed' BEFORE 'accepted';--> statement-breakpoint
ALTER TYPE "public"."quote_status" ADD VALUE 'withdrawn';--> statement-breakpoint
CREATE TABLE "terms_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_name_id" uuid NOT NULL,
	"language" "doc_locale" NOT NULL,
	"version" integer NOT NULL,
	"version_date" date NOT NULL,
	"status" "terms_status" DEFAULT 'draft' NOT NULL,
	"body" text NOT NULL,
	"withdrawal_form" text NOT NULL,
	"first_sent_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_versions_unique" UNIQUE("trade_name_id","language","version"),
	CONSTRAINT "terms_version_positive" CHECK ("terms_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "quote_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"signer_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quote_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "quote_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"sort_order" smallint NOT NULL,
	"label" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"trigger" text NOT NULL,
	"due_date" date,
	"milestone" text,
	"reached_at" timestamp with time zone,
	"invoice_id" uuid,
	CONSTRAINT "quote_payments_order" UNIQUE("quote_id","sort_order"),
	CONSTRAINT "quote_payments_positive" CHECK ("quote_payments"."amount_cents" > 0),
	CONSTRAINT "quote_payments_date" CHECK (("quote_payments"."trigger" = 'date') = ("quote_payments"."due_date" IS NOT NULL)),
	CONSTRAINT "quote_payments_other" CHECK ("quote_payments"."trigger" <> 'other' OR "quote_payments"."milestone" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "quote_signers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"role" "signer_role" NOT NULL,
	"contact_id" uuid,
	"user_id" uuid,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"first_viewed_at" timestamp with time zone,
	"signed_at" timestamp with time zone,
	"method" text,
	"typed_name" text,
	"signature_file_id" uuid,
	"statements" jsonb,
	"terms_version_id" uuid,
	"document_sha256" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quote_signers_role" UNIQUE("quote_id","role"),
	CONSTRAINT "quote_signers_user" CHECK (("quote_signers"."role" = 'studex') = ("quote_signers"."user_id" IS NOT NULL)),
	CONSTRAINT "quote_signers_proof" CHECK ("quote_signers"."signed_at" IS NULL OR ("quote_signers"."method" IS NOT NULL AND "quote_signers"."typed_name" IS NOT NULL AND "quote_signers"."document_sha256" IS NOT NULL AND "quote_signers"."terms_version_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "withdrawals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"contract_reference" text NOT NULL,
	"statement" text NOT NULL,
	"source" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"in_time" boolean,
	"receipt_sent_at" timestamp with time zone,
	"refund_due_on" date NOT NULL,
	"refund_cents" integer,
	"refund_decided_by" uuid,
	"refunded_at" timestamp with time zone,
	CONSTRAINT "withdrawals_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "withdrawals_refund" CHECK ("withdrawals"."refund_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "vat_number_pending_by" uuid;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "vat_number_pending_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trade_names" ADD COLUMN "contract_signing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "price_includes_vat" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "includes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "excludes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "unit_price_incl_cents" integer;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD COLUMN "unit_price_incl_cents" integer;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "flow" "quote_flow" DEFAULT 'simple' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "includes_text" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "excludes_text" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "terms_version_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "contract_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "document_sha256" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "signed_file_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "signed_sha256" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "concluded_on" date;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "withdraw_until" date;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "early_start" boolean;--> statement-breakpoint
ALTER TABLE "terms_versions" ADD CONSTRAINT "terms_versions_trade_name_id_trade_names_id_fk" FOREIGN KEY ("trade_name_id") REFERENCES "public"."trade_names"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_versions" ADD CONSTRAINT "terms_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_links" ADD CONSTRAINT "quote_links_signer_id_quote_signers_id_fk" FOREIGN KEY ("signer_id") REFERENCES "public"."quote_signers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_payments" ADD CONSTRAINT "quote_payments_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_payments" ADD CONSTRAINT "quote_payments_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_signers" ADD CONSTRAINT "quote_signers_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_signers" ADD CONSTRAINT "quote_signers_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_signers" ADD CONSTRAINT "quote_signers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_signers" ADD CONSTRAINT "quote_signers_signature_file_id_files_id_fk" FOREIGN KEY ("signature_file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_signers" ADD CONSTRAINT "quote_signers_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_refund_decided_by_users_id_fk" FOREIGN KEY ("refund_decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "terms_one_active" ON "terms_versions" USING btree ("trade_name_id","language") WHERE "terms_versions"."status" = 'active';--> statement-breakpoint
CREATE INDEX "quote_links_signer_idx" ON "quote_links" USING btree ("signer_id");--> statement-breakpoint
CREATE INDEX "quote_signers_contact_idx" ON "quote_signers" USING btree ("contact_id");--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_vat_number_pending_by_users_id_fk" FOREIGN KEY ("vat_number_pending_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_signed_file_id_files_id_fk" FOREIGN KEY ("signed_file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Only Studex signs contracts; Faro goes on as before until it has its own conditions.
UPDATE "trade_names" SET "contract_signing" = true WHERE "slug" = 'studex';
