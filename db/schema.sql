CREATE TABLE IF NOT EXISTS settings(id TEXT PRIMARY KEY,label TEXT NOT NULL,value JSONB NOT NULL,version INT NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS access_policies(id TEXT PRIMARY KEY,label TEXT NOT NULL,value JSONB NOT NULL,version INT NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit_entries(seq BIGSERIAL PRIMARY KEY,entity_type TEXT NOT NULL,entity_id TEXT NOT NULL,operation TEXT NOT NULL CHECK(operation IN ('INSERT','UPDATE','DELETE')),actor_id TEXT NOT NULL,db_principal TEXT NOT NULL,ip TEXT NOT NULL,user_agent TEXT NOT NULL,correlation_id UUID NOT NULL,before_data JSONB,after_data JSONB,diff JSONB NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
CREATE OR REPLACE FUNCTION capture_record_change() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE old_json JSONB;new_json JSONB;changes JSONB;actor TEXT;cid TEXT;
BEGIN
 actor=nullif(current_setting('app.actor_id',true),'');cid=nullif(current_setting('app.correlation_id',true),'');
 IF actor IS NULL OR cid IS NULL THEN RAISE EXCEPTION 'AUDIT_CONTEXT_REQUIRED'; END IF;
 IF TG_OP='UPDATE' THEN IF OLD.id<>NEW.id THEN RAISE EXCEPTION 'ENTITY_ID_IMMUTABLE'; END IF; IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'VERSION_MUST_INCREMENT'; END IF; END IF;
 old_json=CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;new_json=CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
 SELECT COALESCE(jsonb_object_agg(k,jsonb_build_object('before',old_json->k,'after',new_json->k)),'{}'::jsonb) INTO changes FROM (SELECT jsonb_object_keys(COALESCE(old_json,'{}'::jsonb)||COALESCE(new_json,'{}'::jsonb)) AS k) keys WHERE (old_json->k) IS DISTINCT FROM (new_json->k);
 INSERT INTO public.audit_entries(entity_type,entity_id,operation,actor_id,db_principal,ip,user_agent,correlation_id,before_data,after_data,diff) VALUES(TG_TABLE_NAME,COALESCE(new_json->>'id',old_json->>'id'),TG_OP,actor,session_user,COALESCE(current_setting('app.ip',true),''),COALESCE(current_setting('app.user_agent',true),''),cid::uuid,old_json,new_json,changes);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS settings_audit ON settings;CREATE TRIGGER settings_audit AFTER INSERT OR UPDATE OR DELETE ON settings FOR EACH ROW EXECUTE FUNCTION capture_record_change();
DROP TRIGGER IF EXISTS policies_audit ON access_policies;CREATE TRIGGER policies_audit AFTER INSERT OR UPDATE OR DELETE ON access_policies FOR EACH ROW EXECUTE FUNCTION capture_record_change();
CREATE OR REPLACE FUNCTION protect_audit_entry() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'AUDIT_ENTRY_IMMUTABLE'; END $$;
DROP TRIGGER IF EXISTS audit_entry_guard ON audit_entries;CREATE TRIGGER audit_entry_guard BEFORE UPDATE OR DELETE ON audit_entries FOR EACH ROW EXECUTE FUNCTION protect_audit_entry();
REVOKE ALL ON FUNCTION capture_record_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION protect_audit_entry() FROM PUBLIC;
REVOKE ALL ON TABLE audit_entries FROM PUBLIC;
REVOKE ALL ON SEQUENCE audit_entries_seq_seq FROM PUBLIC;
