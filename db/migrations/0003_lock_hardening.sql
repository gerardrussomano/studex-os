-- Review hardening:
-- 1. The instalment label (printed on the invoice) and the source quote are
--    locked once an invoice is issued, like every other printed field.
-- 2. TRUNCATE bypasses row triggers, so the tables that must keep a full trail
--    (invoices, invoice lines, expenses, expense files, audit log) refuse it too.
CREATE OR REPLACE FUNCTION studex_invoice_lock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Invoice % is issued and cannot be deleted; create a credit note instead', OLD.number
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status <> 'draft' THEN
    IF NEW.status = 'draft' THEN
      RAISE EXCEPTION 'Invoice % cannot go back to draft', OLD.number USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.kind, NEW.trade_name_id, NEW.series_prefix, NEW.series_year, NEW.sequence_number, NEW.number,
        NEW.customer_contact_id, NEW.customer_organisation_id, NEW.seller_snapshot, NEW.customer_snapshot,
        NEW.credited_invoice_id, NEW.language, NEW.issue_date, NEW.service_date_from, NEW.service_date_to,
        NEW.payment_terms_days, NEW.due_date, NEW.vat_scheme, NEW.legal_notes, NEW.subtotal_excl_cents,
        NEW.vat_total_cents, NEW.total_incl_cents, NEW.vat_breakdown, NEW.issued_at, NEW.issued_by, NEW.deleted_at,
        NEW.instalment_label, NEW.quote_id)
       IS DISTINCT FROM
       (OLD.kind, OLD.trade_name_id, OLD.series_prefix, OLD.series_year, OLD.sequence_number, OLD.number,
        OLD.customer_contact_id, OLD.customer_organisation_id, OLD.seller_snapshot, OLD.customer_snapshot,
        OLD.credited_invoice_id, OLD.language, OLD.issue_date, OLD.service_date_from, OLD.service_date_to,
        OLD.payment_terms_days, OLD.due_date, OLD.vat_scheme, OLD.legal_notes, OLD.subtotal_excl_cents,
        OLD.vat_total_cents, OLD.total_incl_cents, OLD.vat_breakdown, OLD.issued_at, OLD.issued_by, OLD.deleted_at,
        OLD.instalment_label, OLD.quote_id)
    THEN
      RAISE EXCEPTION 'Invoice % is issued and locked; create a credit note instead', OLD.number
        USING ERRCODE = 'check_violation';
    END IF;
    -- the stored PDF of an issued invoice is written once
    IF OLD.pdf_file_id IS NOT NULL AND NEW.pdf_file_id IS DISTINCT FROM OLD.pdf_file_id THEN
      RAISE EXCEPTION 'Invoice % PDF is already stored', OLD.number USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION studex_no_truncate() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % cannot be truncated', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER invoices_no_truncate BEFORE TRUNCATE ON invoices FOR EACH STATEMENT EXECUTE FUNCTION studex_no_truncate();
--> statement-breakpoint
CREATE TRIGGER invoice_lines_no_truncate BEFORE TRUNCATE ON invoice_lines FOR EACH STATEMENT EXECUTE FUNCTION studex_no_truncate();
--> statement-breakpoint
CREATE TRIGGER expenses_no_truncate BEFORE TRUNCATE ON expenses FOR EACH STATEMENT EXECUTE FUNCTION studex_no_truncate();
--> statement-breakpoint
CREATE TRIGGER expense_files_no_truncate BEFORE TRUNCATE ON expense_files FOR EACH STATEMENT EXECUTE FUNCTION studex_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION studex_no_truncate();
