-- Which commission lines each commission correction cancels or moves (12 December 2026), so the commission per
-- client and month is traceable for the partner pages.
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

--> statement-breakpoint
-- The corrections booked on 11/12 December 2026 recorded the lines they correct in their activity-log entry
-- ("correctsEntryIds"); turn that into parts. Each correction matches exactly one log entry (same account and amount).
INSERT INTO commission_correction_parts (correction_entry_id, corrected_entry_id, amount_cents)
SELECT e.id, l.id, sign(e.amount_cents)::bigint * l.amount_cents
FROM ledger_entries e
JOIN audit_logs a ON a.action = 'partner_commission.booked' AND a.entity_id = e.account_id::text
  AND coalesce((a.metadata->>'correction')::boolean, false) AND (a.metadata->>'amountCents')::bigint = e.amount_cents
CROSS JOIN LATERAL jsonb_array_elements_text(a.metadata->'correctsEntryIds') AS corrected(id)
JOIN ledger_entries l ON l.id = corrected.id::bigint AND l.entry_type = 'partner_commission'
WHERE e.entry_type = 'commission_correction';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ledger_entries e WHERE e.entry_type = 'commission_correction'
      AND e.amount_cents <> coalesce((SELECT sum(p.amount_cents) FROM commission_correction_parts p WHERE p.correction_entry_id = e.id), 0)) THEN
    RAISE EXCEPTION 'a commission correction does not match its parts';
  END IF;
END $$;

-- Only the Next.js server may access this table. No browser Data API grants.
ALTER TABLE public."commission_correction_parts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."commission_correction_parts" FROM PUBLIC, anon, authenticated;
