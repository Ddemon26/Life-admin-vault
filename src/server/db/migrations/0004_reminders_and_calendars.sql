CREATE TYPE "public"."reminder_field" AS ENUM('issueDate', 'expiryDate', 'renewalDate');--> statement-breakpoint
CREATE TYPE "public"."reminder_status" AS ENUM('pending', 'sent');--> statement-breakpoint
CREATE TABLE "calendar_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"secret_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_feeds_secret_token_unique" UNIQUE("secret_token"),
	CONSTRAINT "calendar_feeds_household_id_user_id_unique" UNIQUE("household_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "notification_prefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"digest_hour" integer DEFAULT 9 NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_prefs_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "reminder_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"reminder_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"digest_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_deliveries_household_id_reminder_id_user_id_unique" UNIQUE("household_id","reminder_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "reminder_digests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"local_day" date NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_digests_user_id_local_day_unique" UNIQUE("user_id","local_day")
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"date_field" "reminder_field" NOT NULL,
	"offset_days" integer NOT NULL,
	"event_date" date NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"status" "reminder_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_household_id_document_id_date_field_offset_days_unique" UNIQUE("household_id","document_id","date_field","offset_days"),
	CONSTRAINT "reminders_household_id_id_unique" UNIQUE("household_id","id")
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "reminders_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "reminder_offsets" integer[] DEFAULT ARRAY[90, 30, 7]::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_feeds" ADD CONSTRAINT "calendar_feeds_household_id_user_id_household_members_household_id_user_id_fk" FOREIGN KEY ("household_id","user_id") REFERENCES "public"."household_members"("household_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_digest_id_reminder_digests_id_fk" FOREIGN KEY ("digest_id") REFERENCES "public"."reminder_digests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_household_id_reminder_id_reminders_household_id_id_fk" FOREIGN KEY ("household_id","reminder_id") REFERENCES "public"."reminders"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_digests" ADD CONSTRAINT "reminder_digests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_household_id_document_id_documents_household_id_id_fk" FOREIGN KEY ("household_id","document_id") REFERENCES "public"."documents"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminder_deliveries_digest_idx" ON "reminder_deliveries" USING btree ("digest_id");--> statement-breakpoint
CREATE INDEX "reminders_household_due_idx" ON "reminders" USING btree ("household_id","due_at");--> statement-breakpoint
INSERT INTO "reminders" ("household_id", "document_id", "date_field", "offset_days", "event_date", "due_at")
SELECT doc."household_id", doc."id", dates.field::reminder_field, d.lead_days, dates.event_date,
       (dates.event_date - d.lead_days)::timestamp AT TIME ZONE 'UTC'
FROM "documents" AS doc
CROSS JOIN LATERAL (VALUES ('issueDate', doc."issue_date"), ('expiryDate', doc."expiry_date"), ('renewalDate', doc."renewal_date")) AS dates(field, event_date)
CROSS JOIN LATERAL unnest(doc."reminder_offsets") AS d(lead_days)
WHERE dates.event_date IS NOT NULL AND doc."deleted_at" IS NULL AND doc."reminders_enabled";
