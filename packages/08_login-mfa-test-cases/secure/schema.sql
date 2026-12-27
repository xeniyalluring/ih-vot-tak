CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),email text NOT NULL UNIQUE,password_hash text NOT NULL,role text NOT NULL DEFAULT 'user' CHECK(role IN ('user','reviewer')),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash text NOT NULL UNIQUE,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS claims(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_id text NOT NULL UNIQUE,user_id uuid NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('WATCH','WRITE')),content text,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),amount integer NOT NULL DEFAULT 0 CHECK(amount>=0 AND amount<=5000),created_at timestamptz NOT NULL DEFAULT now(),decided_at timestamptz);
CREATE TABLE IF NOT EXISTS ledger(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),claim_id uuid NOT NULL UNIQUE REFERENCES claims(id),user_id uuid NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('WATCH','WRITE')),amount integer NOT NULL CHECK(amount>0 AND amount<=5000),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS claims_user_idx ON claims(user_id);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger(user_id);
-- Application database role must not be a superuser or table owner in production.
-- RLS for direct database access requires a separate design; this API exclusively mediates queries.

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
