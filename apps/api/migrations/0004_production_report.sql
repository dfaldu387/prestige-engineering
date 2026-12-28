CREATE TABLE "production_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"generator_note" varchar(200),
	"no_operator_note" varchar(200),
	"setting_note" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "production_reports_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE "production_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"operator" varchar(80) NOT NULL,
	"is_ot" boolean DEFAULT false NOT NULL,
	"machine" varchar(40) NOT NULL,
	"item" varchar(200) NOT NULL,
	"setup" varchar(40),
	"cycle_time" numeric(9, 2) NOT NULL,
	"loading_time" numeric(9, 2),
	"hours" numeric(5, 2) NOT NULL,
	"actual" integer NOT NULL,
	"setting_time" numeric(5, 2),
	"breakdown" numeric(5, 2),
	"no_electricity" numeric(5, 2),
	"ot_hours" numeric(5, 2),
	CONSTRAINT "production_runs_target_chk" CHECK ("production_runs"."cycle_time" > 0 and "production_runs"."hours" > 0 and "production_runs"."actual" >= 0)
);
--> statement-breakpoint
ALTER TABLE "production_runs" ADD CONSTRAINT "production_runs_report_id_production_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."production_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "production_runs_report_uidx" ON "production_runs" USING btree ("report_id","sequence");