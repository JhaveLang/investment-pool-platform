CREATE TABLE "commission_correction_parts" (
	"correction_entry_id" bigint NOT NULL,
	"corrected_entry_id" bigint NOT NULL,
	"amount_cents" bigint NOT NULL,
	CONSTRAINT "commission_correction_parts_correction_entry_id_corrected_entry_id_pk" PRIMARY KEY("correction_entry_id","corrected_entry_id"),
	CONSTRAINT "commission_correction_parts_amount_non_zero" CHECK ("commission_correction_parts"."amount_cents" <> 0)
);
--> statement-breakpoint
ALTER TABLE "commission_correction_parts" ADD CONSTRAINT "commission_correction_parts_correction_entry_id_ledger_entries_id_fk" FOREIGN KEY ("correction_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_correction_parts" ADD CONSTRAINT "commission_correction_parts_corrected_entry_id_ledger_entries_id_fk" FOREIGN KEY ("corrected_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE TRIGGER commission_correction_parts_append_only
  BEFORE UPDATE OR DELETE ON commission_correction_parts
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER commission_correction_parts_no_truncate
  BEFORE TRUNCATE ON commission_correction_parts
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_mutation();

