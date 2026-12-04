CREATE TABLE "inbound_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"message_key" text NOT NULL,
	"document_ids" uuid[] NOT NULL,
	"queued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbound_messages_household_id_message_key_unique" UNIQUE("household_id","message_key")
);
--> statement-breakpoint
ALTER TABLE "households" ALTER COLUMN "inbound_token" SET DEFAULT replace(gen_random_uuid()::text, '-', '');--> statement-breakpoint
UPDATE "households" SET "inbound_token" = replace(gen_random_uuid()::text, '-', '') WHERE "inbound_token" IS NULL;--> statement-breakpoint
ALTER TABLE "households" ALTER COLUMN "inbound_token" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
