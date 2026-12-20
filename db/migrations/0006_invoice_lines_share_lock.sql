-- The line lock read the parent invoice without a lock, so a line inserted
-- while another transaction was issuing the invoice could still see 'draft'
-- and slip in. FOR SHARE conflicts with the issuer's row update: the line
-- change waits for the issue to commit and then sees the issued status.
-- (Issuing code must in turn lock the invoice row FOR UPDATE before it reads
-- the lines to compute totals; see lib/invoices in Phase 3.)
CREATE OR REPLACE FUNCTION studex_invoice_lines_lock() RETURNS trigger AS $$
DECLARE
  parent_status invoice_status;
  parent_id uuid;
BEGIN
  parent_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  SELECT status INTO parent_status FROM invoices WHERE id = parent_id FOR SHARE;
  IF parent_status IS NOT NULL AND parent_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of an issued invoice cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    SELECT status INTO parent_status FROM invoices WHERE id = OLD.invoice_id FOR SHARE;
    IF parent_status <> 'draft' THEN
      RAISE EXCEPTION 'Lines of an issued invoice cannot change' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
