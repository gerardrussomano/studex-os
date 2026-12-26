-- What was sent to a customer, and what was signed, never changes, not even by mistake.
-- studex.anonymise is the same key the erasure of a person already uses (0009).
CREATE FUNCTION studex_terms_lock() RETURNS trigger AS $$
BEGIN
  IF OLD.first_sent_at IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' OR
     (NEW.trade_name_id, NEW.language, NEW.version, NEW.version_date, NEW.body, NEW.withdrawal_form, NEW.first_sent_at)
     IS DISTINCT FROM
     (OLD.trade_name_id, OLD.language, OLD.version, OLD.version_date, OLD.body, OLD.withdrawal_form, OLD.first_sent_at)
  THEN
    RAISE EXCEPTION 'These terms were sent to a customer; make a new version' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;                                -- only its status may change
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER terms_versions_lock BEFORE UPDATE OR DELETE ON terms_versions
  FOR EACH ROW EXECUTE FUNCTION studex_terms_lock();
--> statement-breakpoint
CREATE FUNCTION studex_contract_lock() RETURNS trigger AS $$
BEGIN
  IF OLD.flow <> 'contract' OR OLD.sent_at IS NULL
     OR current_setting('studex.anonymise', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);               -- quotes without a contract: as always
  END IF;
  IF TG_OP = 'DELETE' OR NEW.status = 'draft' OR
     (NEW.flow, NEW.trade_name_id, NEW.number, NEW.customer_contact_id, NEW.customer_organisation_id, NEW.language,
      NEW.issue_date, NEW.valid_until, NEW.total_incl_cents, NEW.includes_text, NEW.excludes_text,
      NEW.terms_version_id, NEW.contract_snapshot, NEW.document_sha256, NEW.sent_at)
     IS DISTINCT FROM
     (OLD.flow, OLD.trade_name_id, OLD.number, OLD.customer_contact_id, OLD.customer_organisation_id, OLD.language,
      OLD.issue_date, OLD.valid_until, OLD.total_incl_cents, OLD.includes_text, OLD.excludes_text,
      OLD.terms_version_id, OLD.contract_snapshot, OLD.document_sha256, OLD.sent_at)
     OR (OLD.signed_file_id IS NOT NULL AND
         (NEW.signed_file_id, NEW.signed_sha256, NEW.concluded_on) IS DISTINCT FROM
         (OLD.signed_file_id, OLD.signed_sha256, OLD.concluded_on))
  THEN
    RAISE EXCEPTION 'Quote % was sent to be signed; make a new version', OLD.number USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER quotes_contract_lock BEFORE UPDATE OR DELETE ON quotes
  FOR EACH ROW EXECUTE FUNCTION studex_contract_lock();
--> statement-breakpoint
CREATE FUNCTION studex_signature_lock() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NULL OR current_setting('studex.anonymise', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'A signature cannot change' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER quote_signers_lock BEFORE UPDATE OR DELETE ON quote_signers
  FOR EACH ROW EXECUTE FUNCTION studex_signature_lock();
