ALTER TABLE "buyer_order_lines" ADD COLUMN "invoiced_qty" numeric(14, 3) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "buyer_orders" ADD COLUMN "sales_invoice_no" varchar(60);--> statement-breakpoint
ALTER TABLE "buyer_orders" ADD COLUMN "sales_invoice_date" date;