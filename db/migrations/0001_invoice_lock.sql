-- Issued invoices and credit notes can never be edited or deleted (PROMPT 5.8).
-- Once status <> 'draft', only lifecycle columns may change: status, sent_at,
-- paid_at, amount_paid_cents, payment link/provider fields, pdf_file_id and updated_at.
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
        NEW.vat_total_cents, NEW.total_incl_cents, NEW.vat_breakdown, NEW.issued_at, NEW.issued_by, NEW.deleted_at)
       IS DISTINCT FROM
       (OLD.kind, OLD.trade_name_id, OLD.series_prefix, OLD.series_year, OLD.sequence_number, OLD.number,
        OLD.customer_contact_id, OLD.customer_organisation_id, OLD.seller_snapshot, OLD.customer_snapshot,
        OLD.credited_invoice_id, OLD.language, OLD.issue_date, OLD.service_date_from, OLD.service_date_to,
        OLD.payment_terms_days, OLD.due_date, OLD.vat_scheme, OLD.legal_notes, OLD.subtotal_excl_cents,
        OLD.vat_total_cents, OLD.total_incl_cents, OLD.vat_breakdown, OLD.issued_at, OLD.issued_by, OLD.deleted_at)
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
CREATE TRIGGER invoices_lock
  BEFORE UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION studex_invoice_lock();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION studex_invoice_lines_lock() RETURNS trigger AS $$
DECLARE
  parent_status invoice_status;
  parent_id uuid;
BEGIN
  parent_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  SELECT status INTO parent_status FROM invoices WHERE id = parent_id;
  IF parent_status IS NOT NULL AND parent_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of an issued invoice cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    SELECT status INTO parent_status FROM invoices WHERE id = OLD.invoice_id;
    IF parent_status <> 'draft' THEN
      RAISE EXCEPTION 'Lines of an issued invoice cannot change' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_lock
  BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines
  FOR EACH ROW EXECUTE FUNCTION studex_invoice_lines_lock();
--> statement-breakpoint
-- Receipts are never deleted, only archived (PROMPT 5.6).
CREATE OR REPLACE FUNCTION studex_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are never deleted; archive them instead', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER expenses_no_delete BEFORE DELETE ON expenses FOR EACH ROW EXECUTE FUNCTION studex_no_delete();
--> statement-breakpoint
CREATE TRIGGER expense_files_no_delete BEFORE DELETE ON expense_files FOR EACH ROW EXECUTE FUNCTION studex_no_delete();
--> statement-breakpoint
-- The audit log is append-only.
CREATE TRIGGER audit_log_no_delete BEFORE DELETE OR UPDATE ON audit_log FOR EACH ROW EXECUTE FUNCTION studex_no_delete();
