CREATE TABLE IF NOT EXISTS settings(id TEXT PRIMARY KEY,label TEXT NOT NULL,value JSONB NOT NULL,version INT NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS access_policies(id TEXT PRIMARY KEY,label TEXT NOT NULL,value JSONB NOT NULL,version INT NOT NULL DEFAULT 1,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit_entries(seq BIGSERIAL PRIMARY KEY,entity_type TEXT NOT NULL,entity_id TEXT NOT NULL,operation TEXT NOT NULL CHECK(operation IN ('INSERT','UPDATE','DELETE')),actor_id TEXT NOT NULL,db_principal TEXT NOT NULL,ip TEXT NOT NULL,user_agent TEXT NOT NULL,correlation_id UUID NOT NULL,before_data JSONB,after_data JSONB,diff JSONB NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
CREATE OR REPLACE FUNCTION capture_record_change() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE old_json JSONB;new_json JSONB;changes JSONB;actor TEXT;cid TEXT;
