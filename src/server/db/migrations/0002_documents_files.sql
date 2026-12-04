CREATE TYPE "public"."document_category" AS ENUM('identity', 'insurance', 'vehicle', 'home', 'warranty', 'receipt', 'medical', 'tax', 'finance', 'legal', 'education', 'other');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('processing', 'needs_review', 'active', 'archived');--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"person_id" uuid,
	"title" text NOT NULL,
	"category" "document_category" DEFAULT 'other' NOT NULL,
	"issuer" text,
	"reference_last4" text,
	"issue_date" date,
	"expiry_date" date,
	"renewal_date" date,
	"notes" text DEFAULT '' NOT NULL,
	"status" "document_status" DEFAULT 'processing' NOT NULL,
	"deleted_at" timestamp with time zone,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', title || ' ' || notes)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_household_id_id_unique" UNIQUE("household_id","id")
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"storage_key" uuid NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"position" integer NOT NULL,
	"page_count" integer,
	"text_content" text,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(text_content, ''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "files_household_id_document_id_position_unique" UNIQUE("household_id","document_id","position")
);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_household_id_person_id_people_household_id_id_fk" FOREIGN KEY ("household_id","person_id") REFERENCES "public"."people"("household_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_household_id_document_id_documents_household_id_id_fk" FOREIGN KEY ("household_id","document_id") REFERENCES "public"."documents"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_household_created_idx" ON "documents" USING btree ("household_id","created_at") WHERE "documents"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "documents_household_expiry_idx" ON "documents" USING btree ("household_id","expiry_date") WHERE "documents"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "documents_deleted_idx" ON "documents" USING btree ("deleted_at") WHERE "documents"."deleted_at" is not null;--> statement-breakpoint
CREATE INDEX "documents_search_idx" ON "documents" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "files_search_idx" ON "files" USING gin ("search_vector");