CREATE TABLE "office_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assistant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"request" text NOT NULL,
	"reply" text,
	"status" text DEFAULT 'working' NOT NULL,
	"tool" text,
	"links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "working_tool" text;--> statement-breakpoint
ALTER TABLE "assistants" ADD COLUMN "working_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "office_jobs" ADD CONSTRAINT "office_jobs_assistant_id_assistants_id_fk" FOREIGN KEY ("assistant_id") REFERENCES "public"."assistants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_jobs" ADD CONSTRAINT "office_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "office_jobs_idx" ON "office_jobs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "office_jobs_working_idx" ON "office_jobs" USING btree ("user_id") WHERE "office_jobs"."status" = 'working';