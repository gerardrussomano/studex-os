-- The audit log stays append-only, with one exception: anonymising a person (GDPR)
-- may blank the before/after of that person's rows, and nothing else in them.
CREATE OR REPLACE FUNCTION studex_audit_lock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND current_setting('studex.anonymise', true) = 'on'
     AND NEW.before IS NULL AND NEW.after IS NULL
     AND (NEW.id, NEW.user_id, NEW.action, NEW.entity_type, NEW.entity_id, NEW.at)
         IS NOT DISTINCT FROM
         (OLD.id, OLD.user_id, OLD.action, OLD.entity_type, OLD.entity_id, OLD.at)
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_log rows are never changed or deleted' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER audit_log_no_delete ON audit_log;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_delete BEFORE DELETE OR UPDATE ON audit_log FOR EACH ROW EXECUTE FUNCTION studex_audit_lock();
