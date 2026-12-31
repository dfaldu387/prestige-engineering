ALTER TABLE "jobwork" DROP CONSTRAINT "jobwork_pcs_chk";--> statement-breakpoint
ALTER TABLE "jobwork_receipts" DROP CONSTRAINT "jobwork_receipts_pcs_chk";--> statement-breakpoint
ALTER TABLE "purchase_lines" ADD COLUMN "order_line_id" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "closed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_order_line_id_purchase_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."purchase_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_lines_order_line_idx" ON "purchase_lines" USING btree ("order_line_id");--> statement-breakpoint
ALTER TABLE "jobwork" ADD CONSTRAINT "jobwork_pcs_chk" CHECK ("jobwork"."out_pcs" > 0 or ("jobwork"."out_pcs" = 0 and coalesce("jobwork"."out_kgs", 0) > 0 and "jobwork"."job_id" is null));--> statement-breakpoint
ALTER TABLE "jobwork_receipts" ADD CONSTRAINT "jobwork_receipts_pcs_chk" CHECK ("jobwork_receipts"."pcs" > 0 or ("jobwork_receipts"."pcs" = 0 and coalesce("jobwork_receipts"."kgs", 0) > 0));