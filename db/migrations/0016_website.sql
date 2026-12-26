CREATE TYPE "public"."site_device" AS ENUM('mobile', 'tablet', 'desktop');--> statement-breakpoint
CREATE TYPE "public"."site_event" AS ENUM('view', 'whatsapp', 'form', 'guides');--> statement-breakpoint
CREATE TABLE "guide_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"study" text,
	"lang" "ui_locale" NOT NULL,
	"services_consent" boolean DEFAULT false NOT NULL,
	"consent_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_counts" (
	"day" date NOT NULL,
	"event" "site_event" NOT NULL,
	"page" text NOT NULL,
	"lang" "ui_locale" NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"utm_source" text DEFAULT '' NOT NULL,
	"utm_medium" text DEFAULT '' NOT NULL,
	"utm_campaign" text DEFAULT '' NOT NULL,
	"device" "site_device" NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "site_counts_pk" PRIMARY KEY("day","event","page","lang","source","utm_source","utm_medium","utm_campaign","device")
);
--> statement-breakpoint
CREATE INDEX "guide_requests_created_idx" ON "guide_requests" USING btree ("created_at");