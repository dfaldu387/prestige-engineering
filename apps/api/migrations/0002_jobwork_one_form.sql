ALTER TABLE "jobwork_receipts" ALTER COLUMN "challan_no" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "jobwork" ADD COLUMN "invoice_received" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobwork" ADD COLUMN "entered_by" varchar(120);
--> statement-breakpoint
UPDATE "jobwork" SET "invoice_received" = true WHERE "invoice_no" IS NOT NULL;
