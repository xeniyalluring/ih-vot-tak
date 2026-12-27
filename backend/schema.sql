CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),email text NOT NULL UNIQUE,password_hash text NOT NULL,role text NOT NULL DEFAULT 'user' CHECK(role IN ('user','reviewer')),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash text NOT NULL UNIQUE,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS claims(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_id text NOT NULL UNIQUE,user_id uuid NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('WATCH','WRITE')),content text,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),amount integer NOT NULL DEFAULT 0 CHECK(amount>=0 AND amount<=5000),created_at timestamptz NOT NULL DEFAULT now(),decided_at timestamptz);
CREATE TABLE IF NOT EXISTS ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),claim_id uuid NOT NULL UNIQUE REFERENCES claims(id),user_id uuid NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('WATCH','WRITE')),amount integer NOT NULL CHECK(amount>0 AND amount<=5000),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS claims_user_idx ON claims(user_id);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger(user_id);
-- Application database role must not be a superuser, have BYPASSRLS, or own any table.
-- Row-level security is enabled below (B04); see the "Access control" section.

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_last_step bigint NOT NULL DEFAULT -1;
CREATE TABLE IF NOT EXISTS auth_tokens(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,purpose text NOT NULL CHECK(purpose IN ('verify','reset')),expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id);

CREATE TABLE IF NOT EXISTS auth_limits(email text PRIMARY KEY,failures integer NOT NULL DEFAULT 0,locked_until timestamptz,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS reviewer_recovery_codes(user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,code_hash text NOT NULL,used_at timestamptz,PRIMARY KEY(user_id,code_hash));
CREATE TABLE IF NOT EXISTS security_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id uuid REFERENCES users(id),action text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS request_limits(key text PRIMARY KEY,count integer NOT NULL,window_start timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS mfa_reissues(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,secret text NOT NULL,expires_at timestamptz NOT NULL);

-- =====================================================================
-- Access control: row-level security (B04)
-- =====================================================================
-- Roles
--   * migration/owner role (runs this file): owns the tables, bypasses RLS.
--     It is never used by the API.
--   * ihvt_app: the API role. LOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB,
--     NOCREATEROLE, owns nothing. The DBA sets its password outside of this
--     file; no secret is stored here.
--
-- Per-transaction context, set by the API with set_config(..., true):
--   app.user_id   = uuid of the authenticated user. Every row policy uses it.
--   app.auth_flow = 'on' for pre-authentication steps only: registration,
--                   login lookup, session-token resolution, e-mail
--                   verification, password reset, logout by token.
-- With neither value set every policy evaluates to false (fail closed).
--
-- Tables auth_limits and request_limits hold no per-user rows (keyed by
-- e-mail or hashed IP/device) and are intentionally left without RLS.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ihvt_app') THEN
    CREATE ROLE ihvt_app LOGIN;
  END IF;
END $$;
ALTER ROLE ihvt_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS LOGIN;

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION app_auth_flow() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT COALESCE(current_setting('app.auth_flow', true), '') = 'on' $$;

-- True when the authenticated user of this transaction is a reviewer.
-- Reads only the caller's own users row (allowed by users_select), so it
-- does not need SECURITY DEFINER and cannot loop back into a policy.
CREATE OR REPLACE FUNCTION app_is_reviewer() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = app_current_user_id() AND u.role = 'reviewer') $$;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_select ON users;
DROP POLICY IF EXISTS users_insert ON users;
DROP POLICY IF EXISTS users_update ON users;
DROP POLICY IF EXISTS users_delete ON users;
CREATE POLICY users_select ON users FOR SELECT USING (id = app_current_user_id() OR app_auth_flow());
CREATE POLICY users_insert ON users FOR INSERT WITH CHECK (app_auth_flow());
CREATE POLICY users_update ON users FOR UPDATE USING (id = app_current_user_id() OR app_auth_flow()) WITH CHECK (id = app_current_user_id() OR app_auth_flow());
CREATE POLICY users_delete ON users FOR DELETE USING (id = app_current_user_id());

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sessions_select ON sessions;
DROP POLICY IF EXISTS sessions_insert ON sessions;
DROP POLICY IF EXISTS sessions_update ON sessions;
DROP POLICY IF EXISTS sessions_delete ON sessions;
CREATE POLICY sessions_select ON sessions FOR SELECT USING (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY sessions_insert ON sessions FOR INSERT WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY sessions_update ON sessions FOR UPDATE USING (user_id = app_current_user_id() OR app_auth_flow()) WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY sessions_delete ON sessions FOR DELETE USING (user_id = app_current_user_id() OR app_auth_flow());

ALTER TABLE claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS claims_select ON claims;
DROP POLICY IF EXISTS claims_insert ON claims;
DROP POLICY IF EXISTS claims_update ON claims;
DROP POLICY IF EXISTS claims_delete ON claims;
CREATE POLICY claims_select ON claims FOR SELECT USING (user_id = app_current_user_id() OR app_is_reviewer());
CREATE POLICY claims_insert ON claims FOR INSERT WITH CHECK (user_id = app_current_user_id());
CREATE POLICY claims_update ON claims FOR UPDATE USING (user_id = app_current_user_id() OR app_is_reviewer()) WITH CHECK (user_id = app_current_user_id() OR app_is_reviewer());
CREATE POLICY claims_delete ON claims FOR DELETE USING (user_id = app_current_user_id());

-- Ledger is append-only: no UPDATE/DELETE policy exists, so no role can
-- change or remove a ledger row. Only a reviewer may insert (approval).
ALTER TABLE ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ledger_select ON ledger;
DROP POLICY IF EXISTS ledger_insert ON ledger;
CREATE POLICY ledger_select ON ledger FOR SELECT USING (user_id = app_current_user_id() OR app_is_reviewer());
CREATE POLICY ledger_insert ON ledger FOR INSERT WITH CHECK (app_is_reviewer());

ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS auth_tokens_select ON auth_tokens;
DROP POLICY IF EXISTS auth_tokens_insert ON auth_tokens;
DROP POLICY IF EXISTS auth_tokens_update ON auth_tokens;
DROP POLICY IF EXISTS auth_tokens_delete ON auth_tokens;
CREATE POLICY auth_tokens_select ON auth_tokens FOR SELECT USING (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY auth_tokens_insert ON auth_tokens FOR INSERT WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY auth_tokens_update ON auth_tokens FOR UPDATE USING (user_id = app_current_user_id() OR app_auth_flow()) WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY auth_tokens_delete ON auth_tokens FOR DELETE USING (user_id = app_current_user_id() OR app_auth_flow());

ALTER TABLE reviewer_recovery_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reviewer_recovery_codes_select ON reviewer_recovery_codes;
DROP POLICY IF EXISTS reviewer_recovery_codes_insert ON reviewer_recovery_codes;
DROP POLICY IF EXISTS reviewer_recovery_codes_update ON reviewer_recovery_codes;
DROP POLICY IF EXISTS reviewer_recovery_codes_delete ON reviewer_recovery_codes;
CREATE POLICY reviewer_recovery_codes_select ON reviewer_recovery_codes FOR SELECT USING (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY reviewer_recovery_codes_insert ON reviewer_recovery_codes FOR INSERT WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY reviewer_recovery_codes_update ON reviewer_recovery_codes FOR UPDATE USING (user_id = app_current_user_id() OR app_auth_flow()) WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());
CREATE POLICY reviewer_recovery_codes_delete ON reviewer_recovery_codes FOR DELETE USING (user_id = app_current_user_id() OR app_auth_flow());

-- Security audit is append-only: SELECT own rows, INSERT own rows (or during
-- the login flow); no UPDATE/DELETE policy.
ALTER TABLE security_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS security_audit_select ON security_audit;
DROP POLICY IF EXISTS security_audit_insert ON security_audit;
CREATE POLICY security_audit_select ON security_audit FOR SELECT USING (user_id = app_current_user_id());
CREATE POLICY security_audit_insert ON security_audit FOR INSERT WITH CHECK (user_id = app_current_user_id() OR app_auth_flow());

ALTER TABLE mfa_reissues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mfa_reissues_select ON mfa_reissues;
DROP POLICY IF EXISTS mfa_reissues_insert ON mfa_reissues;
DROP POLICY IF EXISTS mfa_reissues_update ON mfa_reissues;
DROP POLICY IF EXISTS mfa_reissues_delete ON mfa_reissues;
CREATE POLICY mfa_reissues_select ON mfa_reissues FOR SELECT USING (user_id = app_current_user_id());
CREATE POLICY mfa_reissues_insert ON mfa_reissues FOR INSERT WITH CHECK (user_id = app_current_user_id());
CREATE POLICY mfa_reissues_update ON mfa_reissues FOR UPDATE USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY mfa_reissues_delete ON mfa_reissues FOR DELETE USING (user_id = app_current_user_id());

-- Privileges of the application role: data access only, no DDL, no ownership.
GRANT USAGE ON SCHEMA public TO ihvt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, claims, ledger, auth_tokens, reviewer_recovery_codes, security_audit, mfa_reissues, auth_limits, request_limits TO ihvt_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ihvt_app;
GRANT EXECUTE ON FUNCTION app_current_user_id(), app_auth_flow(), app_is_reviewer() TO ihvt_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
