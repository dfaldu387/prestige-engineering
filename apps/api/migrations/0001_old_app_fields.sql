ALTER TABLE "buyer_order_lines" ALTER COLUMN "qty" SET DATA TYPE numeric(14, 3);--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ADD COLUMN "type" varchar(8) DEFAULT 'ITEM' NOT NULL;--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ADD COLUMN "pcs" integer;--> statement-breakpoint
UPDATE "buyer_order_lines" SET "pcs" = "qty"::integer;--> statement-breakpoint
ALTER TABLE "buyer_order_lines" ALTER COLUMN "pcs" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "dispatches" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "instrument_changes" ADD COLUMN "changed_on" date DEFAULT (now() at time zone 'Asia/Kolkata')::date NOT NULL;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "gauge_id_no" varchar(80);--> statement-breakpoint
ALTER TABLE "parts" ADD COLUMN "dimensions" jsonb DEFAULT '[]'::jsonb NOT NULL;