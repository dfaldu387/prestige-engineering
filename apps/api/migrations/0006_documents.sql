CREATE TABLE "purchase_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"item" varchar(300) NOT NULL,
	"hsn" varchar(8),
	"qty" numeric(14, 3),
	"rate" numeric(14, 4),
	"packing" numeric(14, 2),
	"discount" numeric(14, 2),
	"taxable" numeric(14, 2) NOT NULL,
	"gst" numeric(5, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(5) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" varchar(60) NOT NULL,
	"date" date NOT NULL,
	"reference" varchar(120),
	"order_date" date,
	"delivery_date" date,
	"delivery_at" varchar(120),
	"payment_term" varchar(60),
	"discount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"note" text,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_kind_chk" CHECK ("purchases"."kind" in ('order', 'bill'))
);
--> statement-breakpoint
DROP INDEX "parties_kind_gst_uidx";--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ADD COLUMN "hsn" varchar(8);--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ADD COLUMN "rate" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ADD COLUMN "gst" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "buyer_orders" ADD COLUMN "company" varchar(10) DEFAULT 'abvigor' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "shift_hours" numeric(4, 2);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "card_no" varchar(30);--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "msme" varchar(30);--> statement-breakpoint
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_parties_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."parties"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_created_by_admins_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_lines_purchase_idx" ON "purchase_lines" USING btree ("purchase_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_order_number_uidx" ON "purchases" USING btree (lower("number")) WHERE "purchases"."kind" = 'order';--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_bill_number_uidx" ON "purchases" USING btree ("supplier_id",lower("number"),extract(year from "date" - interval '3 months')) WHERE "purchases"."kind" = 'bill';--> statement-breakpoint
CREATE INDEX "purchases_date_idx" ON "purchases" USING btree ("kind","date");--> statement-breakpoint
CREATE UNIQUE INDEX "parties_kind_gst_address_uidx" ON "parties" USING btree ("kind","gst",lower(coalesce("address", '')));