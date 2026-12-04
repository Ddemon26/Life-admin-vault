CREATE TYPE "public"."extraction_field" AS ENUM('title', 'category', 'personId', 'issuer', 'issueDate', 'expiryDate', 'renewalDate');--> statement-breakpoint
CREATE TYPE "public"."extraction_source" AS ENUM('text', 'ocr', 'rules', 'ai');--> statement-breakpoint
CREATE TABLE "extracted_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"field" "extraction_field" NOT NULL,
	"value" text NOT NULL,
	"confidence" double precision NOT NULL,
	"source" "extraction_source" NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "extracted_fields_household_id_document_id_field_unique" UNIQUE("household_id","document_id","field")
);
--> statement-breakpoint
ALTER TABLE "extracted_fields" ADD CONSTRAINT "extracted_fields_household_id_document_id_documents_household_id_id_fk" FOREIGN KEY ("household_id","document_id") REFERENCES "public"."documents"("household_id","id") ON DELETE cascade ON UPDATE no action;